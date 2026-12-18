import { describe, expect, it } from 'vitest';
import { backCameras, chooseCamera } from '../lib/camera';

const dev = (deviceId: string, label: string) => ({ deviceId, label, kind: 'videoinput', groupId: '' }) as MediaDeviceInfo;
// How Chrome on a Galaxy S23 lists its cameras.
const s23 = [
  dev('a', 'camera2 1, facing front'),
  dev('b', 'camera2 3, facing back'),
  dev('c', 'camera2 2, facing back'),
  dev('d', 'camera2 0, facing back'),
  { deviceId: 'm', label: 'Microphone', kind: 'audioinput', groupId: '' } as MediaDeviceInfo
];

describe('camera choice', () => {
  it('puts the main back lens first and leaves out the front camera', () => {
    expect(backCameras(s23).map((d) => d.deviceId)).toEqual(['d', 'c', 'b']);
    expect(chooseCamera(s23, null)).toBe('d');
  });

  it('keeps the camera the user picked', () => {
    expect(chooseCamera(s23, 'c')).toBe('c');
    expect(chooseCamera(s23, 'gone')).toBe('d');
  });

  it('copes with phones that give no names', () => {
    expect(chooseCamera([dev('x', ''), dev('y', '')], null)).toBeUndefined();
  });
});
