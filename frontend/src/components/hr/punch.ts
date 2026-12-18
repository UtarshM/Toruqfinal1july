import { Alert } from 'react-native';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../utils/api';

export interface AttendanceBranch {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
}

export interface AttendancePermission {
  mobile_punch: boolean;
  geofence: boolean;
  photo_required: boolean;
  auto_punch_out: boolean;
  branch_id: string | null;
  branch: AttendanceBranch | null;
}

export interface LocationFix {
  lat: number;
  lng: number;
  accuracy: number | null;
  at: number;
}

export const MOBILE_PUNCH_OFF = 'Mobile punching is off for your account';

const LOCATION_TYPES = ['punch_in', 'punch_out', 'lunch_in', 'lunch_out'];
const OPTIONAL_LOCATION_TYPES = ['outdoor_duty', 'personal_work'];
const PHOTO_TYPES = ['punch_in', 'punch_out'];

// Session cache (in memory). Refreshed on screen focus via loadAttendancePermission(true).
let cachedPerm: AttendancePermission | null = null;
let lastFix: LocationFix | null = null;

const normalise = (p: any): AttendancePermission | null => {
  if (!p) return null;
  const b = p.branch;
  return {
    mobile_punch: p.mobile_punch !== false,
    geofence: !!p.geofence,
    photo_required: !!p.photo_required,
    auto_punch_out: !!p.auto_punch_out,
    branch_id: p.branch_id ?? null,
    branch:
      b && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))
        ? { id: String(b.id), name: String(b.name || 'Office'), lat: Number(b.lat), lng: Number(b.lng), radius_m: Number(b.radius_m) || 0 }
        : null,
  };
};

export const getCachedPermission = () => cachedPerm;
export const getLastFix = () => lastFix;

/** GET /hr/attendance-permissions?me=1 (cached for the session unless `force`). */
export async function loadAttendancePermission(force = false): Promise<AttendancePermission | null> {
  if (cachedPerm && !force) return cachedPerm;
  try {
    const res: any = await api.get('/hr/attendance-permissions?me=1');
    cachedPerm = normalise(res?.item);
  } catch {
    // keep the previous value; the server still enforces every rule
  }
  return cachedPerm;
}

/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  new Promise<T | null>((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      }
    );
  });

/**
 * Read the current position. `ask` = request permission if not yet granted.
 * Returns { fix: null, denied: true } when location permission is refused.
 */
export async function getLocationFix(ask = true): Promise<{ fix: LocationFix | null; denied: boolean }> {
  try {
    const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { fix: null, denied: true };
    let pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 8000);
    if (!pos) pos = await withTimeout(Location.getLastKnownPositionAsync({ maxAge: 120000 }), 1500);
    if (!pos) return { fix: null, denied: false };
    lastFix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      at: Date.now(),
    };
    return { fix: lastFix, denied: false };
  } catch {
    return { fix: null, denied: false };
  }
}

async function takePunchPhoto(): Promise<string | null> {
  const cam = await ImagePicker.requestCameraPermissionsAsync();
  if (!cam.granted) {
    Alert.alert('Camera required', 'A selfie is required to punch in / out. Please allow camera access in Settings.');
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({
    cameraType: ImagePicker.CameraType.front,
    quality: 0.4,
    base64: true,
    allowsEditing: false,
  });
  if (res.canceled || !res.assets?.[0]?.base64) return null;
  return `data:image/jpeg;base64,${res.assets[0].base64}`;
}

/**
 * Smart punch: checks permissions, attaches location / selfie as required and POSTs /hr/swipes.
 * Returns null when the punch was cancelled or blocked on the device (an Alert was already shown).
 * Server errors (OUTSIDE_GEOFENCE / LOCATION_REQUIRED / PHOTO_REQUIRED …) are thrown as Error(message).
 */
export async function smartPunch(swipeType: string, note: string): Promise<{ item: any; fix: LocationFix | null } | null> {
  const perm = await loadAttendancePermission();
  if (perm && !perm.mobile_punch) {
    Alert.alert('Punching disabled', `${MOBILE_PUNCH_OFF}. Please use the office device.`);
    return null;
  }

  const body: Record<string, any> = { swipeType, note };
  let fix: LocationFix | null = null;

  if (LOCATION_TYPES.includes(swipeType)) {
    const r = await getLocationFix(true);
    if (r.denied && perm?.geofence) {
      Alert.alert(
        'Location required',
        `Your account can only punch inside the office area${perm.branch ? ` (${perm.branch.name})` : ''}. Please allow location access and try again.`
      );
      return null;
    }
    fix = r.fix;
  } else if (OPTIONAL_LOCATION_TYPES.includes(swipeType)) {
    fix = (await getLocationFix(true)).fix;
  }
  if (fix) {
    body.lat = fix.lat;
    body.lng = fix.lng;
    if (fix.accuracy != null) body.accuracy = fix.accuracy;
  }

  if (perm?.photo_required && PHOTO_TYPES.includes(swipeType)) {
    const photo = await takePunchPhoto();
    if (!photo) return null;
    body.photo = photo;
  }

  const res: any = await api.post('/hr/swipes', body);
  return { item: res?.item, fix };
}
