// A video's player and our own control bar for it, shared by the full-screen viewer (ImageViewer.js: videos
// sent in a chat) and the seasonal easter egg's popup (VideoScreen.js). Three parts: useVideo makes the
// player and keeps track of it, VideoPicture draws the video, VideoControls the bar: a time bar to skip,
// play/pause, the time, mute and volume (the web page's player, video-player.js, has the same).
//
// expo-video's player (Android's ExoPlayer) downloads with its own HTTP client, so it gets the login
// cookie as a header (modules/cookies; uploads and seasonal videos need a login).
import { useEventListener } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { File, Paths } from 'expo-file-system';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getCookie } from '../modules/cookies';
import Icon from './Icon';
import Slider from './Slider';
import { SERVER } from './config';
import { useStyles } from './theme';

// "1:05" from seconds.
function minutes(seconds) {
  const whole = Math.floor(seconds || 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// ----- Each video's volume (the web page's videoVolume / saveVideoVolume)
//
// Videos start at 30% (full volume is loud), and each one remembers where its volume was left: in
// video-volumes.json, {path: volume from 0 to 1}. Only the newest MAX_VIDEO_VOLUMES are kept. (Only the
// volume, not muting: a muted video doesn't stay silent next time.)
const START_VOLUME = 0.3;
const MAX_VIDEO_VOLUMES = 200;
const volumesFile = new File(Paths.document, 'video-volumes.json');

function videoVolumes() {
  try {
    if (volumesFile.exists) return JSON.parse(volumesFile.textSync());
  } catch {}
  return {};
}

function saveVideoVolume(path, volume) {
  const volumes = videoVolumes();
  if (volume === (volumes[path] ?? START_VOLUME)) return;  // (unchanged: nothing to write)
  // An object keeps its keys in the order they were added: taken out and put back, this one is the
  // newest, and the oldest are the first keys.
  delete volumes[path];
  volumes[path] = volume;
  const keys = Object.keys(volumes);
  for (const old of keys.slice(0, keys.length - MAX_VIDEO_VOLUMES)) delete volumes[old];
  try {
    if (!volumesFile.exists) volumesFile.create();
    volumesFile.write(JSON.stringify(volumes));
  } catch {}
}

// A player for one video, playing at once, and what VideoPicture and VideoControls show of it.
// path: the video's address on the server ("/uploads/<id>", "/seasonal/halloween.mp4"), also the key
// its volume is remembered by.
export function useVideo(path) {
  const startVolume = useMemo(() => videoVolumes()[path] ?? START_VOLUME, [path]);
  // The volume as it is now, saved when the video closes (not at every step of a dragged slider). A ref:
  // changing it redraws nothing.
  const lastVolume = useRef(startVolume);
  useEffect(() => () => saveVideoVolume(path, lastVolume.current), [path]);
  const source = useMemo(() => {
    const cookie = getCookie(SERVER);
    return { uri: SERVER + path, headers: cookie ? { Cookie: cookie } : undefined };
  }, [path]);
  const player = useVideoPlayer(source, (created) => {
    created.volume = startVolume;
    created.timeUpdateEventInterval = 0.25;  // "timeUpdate" four times a second, for the time bar
    created.play();
  });
  // Kept up to date by the player's events.
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(startVolume);
  const [muted, setMuted] = useState(false);
  const [natural, setNatural] = useState(null);  // the video's own {width, height}, once loaded
  const seeking = useRef(false);  // the time bar is being dragged: the player's times wait
  // The video's length, once the player knows it. Until then Android reports a huge negative number
  // ("unknown"), so only a real length counts.
  function knowDuration(seconds) {
    if (Number.isFinite(seconds) && seconds > 0) setDuration(seconds);
  }
  useEventListener(player, 'playingChange', ({ isPlaying }) => setPlaying(isPlaying));
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!seeking.current) setTime(currentTime);
    knowDuration(player.duration);
  });
  useEventListener(player, 'volumeChange', (event) => {
    setVolume(event.volume);
    lastVolume.current = event.volume;
  });
  useEventListener(player, 'mutedChange', (event) => setMuted(event.muted));
  useEventListener(player, 'sourceLoad', (event) => {
    const size = event.availableVideoTracks[0]?.size;
    if (size?.width && size?.height) setNatural(size);
    knowDuration(event.duration);
  });
  // At the end it stops (no loop); ▶ then starts it again from the beginning.
  function playOrPause() {
    if (playing) {
      player.pause();
      return;
    }
    if (duration && time >= duration - 0.3) player.currentTime = 0;
    player.play();
  }
  return { player, playing, time, setTime, duration, volume, muted, natural, seeking, playOrPause };
}

// How big the video is drawn: as big as fits in `room` ({width, height}), keeping its shape.
export function videoSize(video, room) {
  const { width, height } = video.natural ?? { width: 16, height: 9 };  // (until we know its shape)
  const scale = Math.min(room.width / width, room.height / height);
  return { width: width * scale, height: height * scale };
}

// The video itself, at `size`. onPress: a tap on it. surfaceType: expo-video's ("textureView" is drawn
// as part of the screen, so it can move along with a finger; see MessageText.js's VideoAttachment).
export function VideoPicture({ video, size, onPress, surfaceType }) {
  const styles = useStyles(makeStyles);
  const { player, playing } = video;
  return (
    <View>
      <VideoView player={player} style={size} nativeControls={false} contentFit="contain" surfaceType={surfaceType} />
      {/* A see-through button over the video: Android's video view keeps taps for itself (see
          MessageText.js's VideoAttachment). */}
      <Pressable onPress={onPress} style={[styles.cover, size]} accessibilityLabel={playing ? 'Pause' : 'Play'} />
      {/* Paused: a round ▶ in the middle (like the one on a chat's video). It lets taps through to the
          button under it (pointerEvents "none"). */}
      {playing ? null : (
        <View style={[styles.cover, size, styles.middle]} pointerEvents="none">
          <View style={styles.playButton}>
            <Icon name="play" size={28} color="#ffffff" />
          </View>
        </View>
      )}
    </View>
  );
}

// The bar: the time bar on top; ▶/⏸, the time, and the sound under it. audio: false for a video without
// sound (the server's file_info says so): the sound button and volume are greyed out and take no touches,
// like the web page's player (video-player.js, setVideoAudio).
export function VideoControls({ video, audio = true }) {
  const styles = useStyles(makeStyles);
  const { player, playing, time, setTime, duration, volume, muted, seeking, playOrPause } = video;
  return (
    <View style={styles.controls}>
      {/* In a row: the Slider takes the free room with flex: 1, which in this column would be height. */}
      <View style={styles.timeBar}>
        <Slider
          value={time} min={0} max={duration || 1} step={0.1}
          onChange={(value) => {
            seeking.current = true;
            setTime(value);
          }}
          onDone={(value) => {
            player.currentTime = value;
            seeking.current = false;
          }}
        />
      </View>
      <View style={styles.row}>
        <Pressable onPress={playOrPause} hitSlop={8} accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Icon name={playing ? 'pause' : 'play'} size={22} color="#ffffff" />
        </Pressable>
        <Text style={styles.time}>{minutes(time)} / {minutes(duration)}</Text>
        {/* (pointerEvents "none": no touches reach the sound controls of a silent video) */}
        <View style={[styles.sound, !audio && styles.silent]} pointerEvents={audio ? 'auto' : 'none'}>
          <Pressable
            onPress={() => { player.muted = !muted; }} hitSlop={8}
            accessibilityLabel={!audio ? 'This video has no sound' : muted ? 'Unmute' : 'Mute'}
          >
            <Icon name={!audio || muted || volume === 0 ? 'volume-x' : 'volume-2'} size={22} color="#ffffff" />
          </Pressable>
          <View style={styles.volume}>
            <Slider
              value={!audio || muted ? 0 : Math.round(volume * 100)} min={0} max={100} step={1}
              onChange={(value) => {
                player.volume = value / 100;
                if (muted && value > 0) player.muted = false;
              }}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (colors, size) => StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0 },
  middle: { alignItems: 'center', justifyContent: 'center' },
  // The same round button as on a chat's video (MessageText.js).
  playButton: {
    width: 56, height: 56, borderRadius: 28, paddingLeft: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.6)', alignItems: 'center', justifyContent: 'center',
  },
  controls: { paddingHorizontal: 10, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 6 },
  time: { flex: 1, color: '#ffffff', fontSize: size(13.6), fontVariant: ['tabular-nums'] },
  timeBar: { flexDirection: 'row' },
  volume: { width: 100, flexDirection: 'row' },
  // The sound button and volume together (the row's gap between them), greyed out for a silent video.
  sound: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  silent: { opacity: 0.4 },
});
