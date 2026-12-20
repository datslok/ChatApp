// The seasonal easter egg's video in a popup (SeasonScreen.js): as big as fits (92% of the width, 80% of
// the height, room left for the controls), playing at once, with our own control bar right under it
// (VideoPlayer.js). A tap on the video plays or pauses; × or a tap beside it closes it. (Videos sent in a
// chat open full screen instead, like pictures: ImageViewer.js.)
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Icon from './Icon';
import { VideoControls, VideoPicture, useVideo, videoSize } from './VideoPlayer';
import { useStyles } from './theme';

// path: the video's address on the server ("/seasonal/halloween.mp4"). onClose: closes it.
export default function VideoScreen({ path, onClose }) {
  const styles = useStyles(makeStyles);
  const screen = useWindowDimensions();
  const video = useVideo(path);
  const size = videoSize(video, { width: screen.width * 0.92, height: screen.height * 0.8 - 90 });
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose} navigationBarTranslucent statusBarTranslucent>
      <View style={styles.backdrop}>
        {/* The dark area around the video closes it too: a layer of its own behind the video, not around
            it (a Pressable around the video took every touch, so the player never showed its controls). */}
        <Pressable style={styles.backdropTap} onPress={onClose} />
        <View style={styles.box}>
          <View>
            <VideoPicture video={video} size={size} onPress={video.playOrPause} />
            {/* A round × (#season-close). Inside the video's corner, not half outside it as on the web page:
                Android ignores taps outside a parent's edges. */}
            <Pressable onPress={onClose} style={styles.close} hitSlop={8} accessibilityLabel="Close">
              <Icon name="x" size={18} color="#ffffff" />
            </Pressable>
          </View>
          <VideoControls video={video} />
        </View>
      </View>
    </Modal>
  );
}

// chat.css's #season-dialog: black, rounded, over a darker backdrop.
const makeStyles = (colors) => StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.8)' },
  // (Its edges spelled out: StyleSheet.absoluteFill did nothing in RN 0.86, see Drawer.js.)
  backdropTap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // The video with its bar under it, in one black box with round corners.
  box: { borderRadius: 8, overflow: 'hidden', backgroundColor: '#000000' },
  close: {
    position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgDarkest,
  },
});
