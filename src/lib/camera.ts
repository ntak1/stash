const BACK = /back|rear|environment|traseira|trás|arrière|hinten|trasera/i;
const FRONT = /front|frontal|user|selfie|facing front/i;

/** Android Chrome names cameras "camera2 0, facing back"; the lowest number is the main lens. */
const cameraNumber = (label: string) => Number(label.match(/camera2?\s*(\d+)/i)?.[1] ?? 99);

/**
 * The back cameras, main lens first. Phones with several back lenses (Samsung
 * Galaxy S2x and others) often give the web the ultra-wide one by default,
 * which can't focus up close, so a barcode stays blurry.
 */
export function backCameras(devices: MediaDeviceInfo[]): MediaDeviceInfo[] {
  const cams = devices.filter((d) => d.kind === 'videoinput');
  // Without names (some browsers) we can't tell lenses apart, so we keep what the browser chose.
  const back = cams.filter((d) => BACK.test(d.label) && !FRONT.test(d.label.replace(/facing back/i, '')));
  return back.sort((a, b) => cameraNumber(a.label) - cameraNumber(b.label));
}

const KEY = 'stash.camera';
export const savedCamera = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const saveCamera = (id: string) => {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode */
  }
};

/** The camera to scan with: the one the user picked before, else the main back lens. */
export function chooseCamera(devices: MediaDeviceInfo[], saved: string | null): string | undefined {
  const list = backCameras(devices);
  return (list.find((d) => d.deviceId === saved) ?? list[0])?.deviceId || undefined;
}
