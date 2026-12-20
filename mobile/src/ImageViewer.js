// A picture or video opened full screen (the web page's #viewer popup), with the phone's own way of looking
// closer: pinch to zoom, drag a zoomed picture around, double tap to zoom in or back out. With several
// (a message's pictures and videos), a swipe left or right goes to the next or previous one (the web's ‹ ›).
// × or the back button closes it; download saves it in the phone's Download folder, share sends it on.
//
// A video (VideoPage) plays at once, with our control bar right under it, and the screen may turn with the
// phone. Sideways it fills the screen: the bars lie over it, and go away after a moment until a tap.
//
// Fingers are read by react-native-gesture-handler and the picture is moved by react-native-reanimated.
// Their code runs on the UI thread (the one drawing the screen) rather than in JavaScript's own,
// so the picture follows the fingers smoothly even while the chat is busy. Values the two share
// are "shared values" (useSharedValue); functions that run there are marked 'worklet'.
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, ToastAndroid, View, useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import Icon from './Icon';
import { useStyles } from './theme';
import { SERVER } from './config';
import { downloadFile, saveFile, shareFile } from './files';
import { VideoControls, VideoPicture, useVideo, videoSize } from './VideoPlayer';

const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const SWIPE = 80;  // how far (in px) a swipe must go to change pictures; less springs back
const CONTROLS_FOR = 3000;  // ms: a sideways video's bars stay this long after the last touch
const BAR_HEIGHT = 50;      // the bar on top, without the phone's own status bar
const CONTROLS_HEIGHT = 80; // a video's control bar (VideoPlayer.js)

// A number kept between low and high.
function clamp(value, low, high) {
  'worklet';
  return Math.min(Math.max(value, low), high);
}

// files: the pictures and videos ({id, filename, size, video, audio}), index: the one to show first.
// onClose: closes the viewer.
// onJump (from the chat info screen's Media tab): a Jump button in the bar, to the message it came in.
export default function ImageViewer({ files, index: start = 0, onClose, onJump }) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  const [busy, setBusy] = useState(null);  // "save" or "share" while that's downloading
  const file = files[index];
  const window = useWindowDimensions();
  const [screen, setScreen] = useState({ width: window.width, height: window.height });  // measured by onLayout
  const isVideo = Boolean(file.video);

  // While a video is open the app may turn with the phone, as far as its auto-rotate setting allows, and
  // is upright again after (see CallParts.js, FocusView).
  useEffect(() => {
    if (!isVideo) return undefined;
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [isVideo]);

  // The bars of a sideways video lie over it: shown at first and after a tap, then hidden again.
  const overVideo = isVideo && screen.width > screen.height;
  const [barsShown, setBarsShown] = useState(true);
  const timer = useRef(null);
  function holdBars() {  // a finger is on them: they stay
    clearTimeout(timer.current);
  }
  function hideBarsLater() {
    clearTimeout(timer.current);
    if (overVideo) timer.current = setTimeout(() => setBarsShown(false), CONTROLS_FOR);
  }
  function toggleBars() {
    if (barsShown) holdBars();
    else hideBarsLater();
    setBarsShown(!barsShown);
  }
  useEffect(() => {
    setBarsShown(true);
    hideBarsLater();
    return () => clearTimeout(timer.current);
  }, [overVideo, file.id]);
  // For both bars. (Hidden, they can't be touched. onTouchStart and onTouchEnd hear every touch inside,
  // whichever button or slider takes it.)
  const bars = {
    pointerEvents: barsShown ? 'auto' : 'none',
    onTouchStart: holdBars,
    onTouchEnd: hideBarsLater,
    onTouchCancel: hideBarsLater,
  };
  const fade = { opacity: barsShown ? 1 : 0 };

  // A swipe: one on or back, going round at the ends (like the web page's stepViewer).
  function step(by) {
    setIndex((now) => (now + by + files.length) % files.length);
  }

  // Both first download the file into the app's own storage (files.js), then hand it on.
  async function save() {
    if (busy) return;
    setBusy('save');
    try {
      const saved = await saveFile(file, await downloadFile(file));
      // A toast: Android's own little notice at the bottom, gone by itself after a moment.
      ToastAndroid.show(`Saved to Download as ${saved.name}`, ToastAndroid.SHORT);
    } catch (error) {
      Alert.alert(`Couldn't save ${file.filename}`, error.message);
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    if (busy) return;
    setBusy('share');
    try {
      await shareFile(await downloadFile(file));
    } catch (error) {
      Alert.alert(error.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    // statusBarTranslucent / navigationBarTranslucent: the black reaches behind the phone's bars.
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* A Modal is a separate window on Android, so gestures need their own root inside it. */}
      <GestureHandlerRootView
        style={styles.backdrop}
        onLayout={(event) => setScreen({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      >
        {/* key: a new picture is a new ZoomablePicture, starting unzoomed with its own size (and a new
            video a new player). */}
        {isVideo ? (
          <VideoPage
            key={file.id} file={file} screen={screen} overVideo={overVideo} bars={bars} fade={fade}
            onTap={overVideo ? toggleBars : null} onStep={files.length > 1 ? step : null}
          />
        ) : (
          <ZoomablePicture key={file.id} file={file} onStep={files.length > 1 ? step : null} />
        )}

        {/* The bar on top: "2 / 5", the file's name, download, share, close. Over the picture, below the status bar. */}
        <View
          {...bars}
          style={[styles.bar, fade, { paddingTop: insets.top + 4, paddingLeft: insets.left + 8, paddingRight: insets.right + 8 }]}
        >
          {files.length > 1 ? <Text style={styles.count}>{index + 1} / {files.length}</Text> : null}
          <Text numberOfLines={1} style={styles.name}>{file.filename}</Text>
          {onJump ? (
            <Pressable onPress={onJump} hitSlop={8} style={styles.button}>
              <Text style={styles.jump}>Jump</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={save} hitSlop={8} style={styles.button} accessibilityLabel="Download">
            {busy === 'save' ? <ActivityIndicator color="#ffffff" /> : <Icon name="download" size={22} color="#ffffff" />}
          </Pressable>
          <Pressable onPress={share} hitSlop={8} style={styles.button} accessibilityLabel="Share">
            {busy === 'share' ? <ActivityIndicator color="#ffffff" /> : <Icon name="share-2" size={22} color="#ffffff" />}
          </Pressable>
          <Pressable onPress={onClose} hitSlop={8} style={styles.button} accessibilityLabel="Close">
            <Icon name="x" size={24} color="#ffffff" />
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// One video. screen: the room there is, {width, height}. Upright: between the bar on top and the phone's
// navigation bar, with its controls right under it; a tap plays or pauses. Sideways (overVideo): as big as
// the whole screen, the controls over its bottom edge (bars and fade, from ImageViewer, hide them); a tap
// shows or hides the bars (onTap), or plays it when it's paused. A swipe, anywhere but on the controls
// (their sliders need it), goes to the next or previous one.
function VideoPage({ file, screen, overVideo, bars, fade, onTap, onStep }) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const video = useVideo(`/uploads/${encodeURIComponent(file.id)}`);
  const above = overVideo ? 0 : insets.top + BAR_HEIGHT;
  const below = overVideo ? 0 : insets.bottom;
  const size = videoSize(video, {
    width: screen.width,
    height: screen.height - above - below - (overVideo ? 0 : CONTROLS_HEIGHT),
  });

  const x = useSharedValue(0);  // how far the finger has pulled the video sideways
  // A new gesture each time: one can't be given to two GestureDetectors. activeOffsetX: it only starts
  // after 15 px sideways, so a tap stays a tap.
  const swipe = () => Gesture.Pan()
    .enabled(onStep !== null)
    .maxPointers(1)
    .activeOffsetX([-15, 15])
    .onUpdate((event) => {
      x.value = event.translationX;
    })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > SWIPE) scheduleOnRN(onStep, event.translationX < 0 ? 1 : -1);
      else x.value = withTiming(0);
    });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  function tap() {
    if (onTap && video.playing) onTap();
    else video.playOrPause();
  }

  return (
    <View style={[styles.stage, { paddingTop: above, paddingBottom: below }]}>
      {/* The dark around the video can be swiped too. */}
      <GestureDetector gesture={swipe()}>
        <View style={styles.around} collapsable={false} />
      </GestureDetector>
      <GestureDetector gesture={swipe()}>
        <Animated.View style={moved}>
          <VideoPicture video={video} size={size} onPress={tap} surfaceType="textureView" />
        </Animated.View>
      </GestureDetector>
      <View
        {...bars}
        style={[
          { width: screen.width }, fade,
          overVideo && [styles.controlsOver, { paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }],
        ]}
      >
        <VideoControls video={video} audio={file.audio !== false} />
      </View>
      {video.natural ? null : <ActivityIndicator style={styles.loading} color="#ffffff" size="large" />}
    </View>
  );
}

// One picture with its gestures. onStep(-1 or 1): swiped to the previous or next one (null: only one).
function ZoomablePicture({ file, onStep }) {
  const styles = useStyles(makeStyles);
  // The area the picture has: the whole screen, measured once the viewer is laid out (onLayout).
  const [screen, setScreen] = useState(useWindowDimensions());
  const [natural, setNatural] = useState(null);  // the picture's own size, once loaded

  // The picture's size on screen at zoom 1: as big as fits, keeping its shape ("contain").
  let shown = { width: screen.width, height: screen.height };
  if (natural) {
    const fit = Math.min(screen.width / natural.width, screen.height / natural.height);
    shown = { width: natural.width * fit, height: natural.height * fit };
  }

  // How the picture is moved: zoomed by `scale` around the screen's middle, then shifted by x, y.
  // The "start" ones remember where a gesture began.
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startFocus = useSharedValue({ x: 0, y: 0 });

  // How far the picture may be shifted at a zoom: until its edge reaches the screen's edge
  // (and not at all along a side where the zoomed picture still fits on the screen).
  const shownWidth = shown.width;
  const shownHeight = shown.height;
  const screenWidth = screen.width;
  const screenHeight = screen.height;
  function limitX(zoom) {
    'worklet';
    return Math.max(0, (shownWidth * zoom - screenWidth) / 2);
  }
  function limitY(zoom) {
    'worklet';
    return Math.max(0, (shownHeight * zoom - screenHeight) / 2);
  }

  // After a gesture: back inside the limits, smoothly (zoomed out past 1 = back to 1).
  function settle() {
    'worklet';
    const zoom = clamp(scale.value, 1, MAX_ZOOM);
    scale.value = withTiming(zoom);
    x.value = withTiming(clamp(x.value, -limitX(zoom), limitX(zoom)));
    y.value = withTiming(clamp(y.value, -limitY(zoom), limitY(zoom)));
  }

  // Two fingers: zoom around the point between them (the focus), so what's under your fingers
  // stays under them. Positions are measured from the screen's middle, where the zoom is centred.
  const pinch = Gesture.Pinch()
    .onStart((event) => {
      startScale.value = scale.value;
      startX.value = x.value;
      startY.value = y.value;
      startFocus.value = { x: event.focalX - screenWidth / 2, y: event.focalY - screenHeight / 2 };
    })
    .onUpdate((event) => {
      // Fingers never lift at exactly the same moment: with one left, Android's last update has the
      // "point between the fingers" on that finger (and the scale measured with it), and the picture
      // jumped there. So only two-finger updates count.
      if (event.numberOfPointers < 2) return;
      // Down to half size while pinching (it springs back to 1 after), up to MAX_ZOOM.
      const zoom = clamp(startScale.value * event.scale, 0.5, MAX_ZOOM);
      const growth = zoom / startScale.value;
      const focusX = event.focalX - screenWidth / 2;
      const focusY = event.focalY - screenHeight / 2;
      // The point that was under the fingers at the start, grown by `growth`, moved to where
      // the fingers are now.
      x.value = focusX - (startFocus.value.x - startX.value) * growth;
      y.value = focusY - (startFocus.value.y - startY.value) * growth;
      scale.value = zoom;
    })
    .onEnd(settle);

  // One finger on a zoomed picture: drag it around. (Only one: with two, the pinch moves it,
  // through the point between the fingers; both writing x and y made it jump.) Not zoomed, with
  // several pictures: the picture follows the finger sideways, and far enough changes pictures.
  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((event) => {
      if (scale.value > 1) {
        x.value = startX.value + event.translationX;
        y.value = startY.value + event.translationY;
      } else if (onStep) {
        x.value = event.translationX;
      }
    })
    .onEnd((event) => {
      if (scale.value <= 1 && onStep && Math.abs(event.translationX) > SWIPE) {
        // scheduleOnRN: from the UI thread back to JavaScript's, where React's state lives.
        // (Swiping left, the finger moving towards negative x, shows the next one.)
        scheduleOnRN(onStep, event.translationX < 0 ? 1 : -1);
        return;
      }
      settle();
    });

  // Double tap: zoomed in → back to the whole picture; else zoom in on the tapped spot.
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDistance(10)  // a finger that moves more than 10 px isn't tapping: give up at once
    .onEnd((event) => {
      if (scale.value > 1) {
        scale.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
        return;
      }
      const tapX = event.x - screenWidth / 2;
      const tapY = event.y - screenHeight / 2;
      scale.value = withTiming(DOUBLE_TAP_ZOOM);
      x.value = withTiming(clamp(-tapX * (DOUBLE_TAP_ZOOM - 1), -limitX(DOUBLE_TAP_ZOOM), limitX(DOUBLE_TAP_ZOOM)));
      y.value = withTiming(clamp(-tapY * (DOUBLE_TAP_ZOOM - 1), -limitY(DOUBLE_TAP_ZOOM), limitY(DOUBLE_TAP_ZOOM)));
    });

  // Race: whichever starts first wins and the other is cancelled, without waiting. A pinch starts as
  // soon as the fingers spread, a double tap only at its second tap. (Exclusive, tried first, made
  // the pinch wait until the double tap gave up, which it only did after half a second.)
  // Pinch and pan are Simultaneous: one finger can drag, then a second join in to pinch.
  const gestures = Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan));

  // Turns the shared values into the picture's transform, on the UI thread, every frame.
  const pictureStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gestures}>
      <View
        style={styles.stage}
        onLayout={(event) => setScreen({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      >
        <Animated.View style={[shown, pictureStyle]}>
          <Image
            source={{ uri: `${SERVER}/uploads/${encodeURIComponent(file.id)}` }}
            style={styles.picture}
            resizeMode="contain"
            onLoad={(event) => setNatural({ width: event.nativeEvent.source.width, height: event.nativeEvent.source.height })}
          />
        </Animated.View>
        {natural ? null : <ActivityIndicator style={styles.loading} color="#ffffff" size="large" />}
      </View>
    </GestureDetector>
  );
}

const makeStyles = (colors, size) => StyleSheet.create({
  // The web page's #viewer: almost black behind the picture.
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.92)' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  picture: { width: '100%', height: '100%' },
  loading: { position: 'absolute' },
  // (Its edges spelled out: StyleSheet.absoluteFill did nothing in RN 0.86, see Drawer.js.)
  around: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  controlsOver: { position: 'absolute', left: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  bar: {
    position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingBottom: 4, backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  count: { color: '#ffffff', fontSize: size(15), paddingLeft: 8 },
  name: { flex: 1, color: '#ffffff', fontSize: size(15), paddingHorizontal: 8 },
  button: { padding: 10 },
  jump: { color: '#ffffff', fontSize: size(15), fontWeight: '600' },
});
