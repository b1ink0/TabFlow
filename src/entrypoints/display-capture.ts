import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

export default defineUnlistedScript(() => {
  const devices = navigator.mediaDevices;
  const activeTracks = new Set<MediaStreamTrack>();
  const capture = devices?.getDisplayMedia;
  if (capture)
    devices.getDisplayMedia = async function (options) {
      const stream = await capture.call(this, options);
      for (const track of stream.getTracks()) activeTracks.add(track);
      return stream;
    };
  Object.defineProperty(globalThis, '__tabflowDisplayCaptureActive', {
    value: () => {
      for (const track of activeTracks)
        if (track.readyState === 'ended') activeTracks.delete(track);
      return activeTracks.size > 0;
    },
  });
});
