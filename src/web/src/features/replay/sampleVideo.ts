export interface VideoFrame {
  time: number
  url: string
}

export interface VideoSample {
  duration: number
  width: number
  height: number
  frames: VideoFrame[]
}

function waitForVideo(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const controller = new AbortController()
    const options = { once: true, signal: controller.signal }
    const finish = (error?: Error) => {
      controller.abort()
      if (error) reject(error)
      else resolve()
    }
    if (signal.aborted) {
      finish(new Error('Video selection changed'))
      return
    }
    signal.addEventListener('abort', () => finish(new Error('Video selection changed')), options)
    video.addEventListener(event, () => finish(), options)
    video.addEventListener('error', () => finish(new Error('Could not decode the file')), options)
  })
}

export async function sampleVideo(video: HTMLVideoElement, signal: AbortSignal, onSample: (sample: VideoSample) => void) {
  try {
    if (video.error) throw new Error('Could not decode the file')
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitForVideo(video, 'loadeddata', signal)
    }
    const { videoWidth: width, videoHeight: height, duration } = video
    if (!Number.isFinite(duration) || duration <= 0 || !width || !height) throw new Error('Missing video metadata')
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = Math.max(1, Math.round(320 * height / width))
    const ctx = canvas.getContext('2d')
    const frames: VideoFrame[] = []
    onSample({ duration, width, height, frames })
    if (!ctx) return

    // These are evenly spaced sample frames for inspection of the imported clip.
    for (const position of [0.08, 0.27, 0.46, 0.65, 0.84]) {
      const seek = waitForVideo(video, 'seeked', signal)
      video.currentTime = duration * position
      await seek
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push({ time: video.currentTime, url: canvas.toDataURL('image/jpeg', 0.8) })
      onSample({ duration, width, height, frames: [...frames] })
    }
  } finally {
    if (!signal.aborted && !video.error) video.currentTime = 0
  }
}
