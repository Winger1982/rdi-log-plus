const COMPANION = 'http://127.0.0.1:17861';
const YAESU_MODES = new Set([
  'LSB', 'USB', 'CW-U', 'FM', 'AM', 'RTTY-LSB', 'CW-L', 'DATA-LSB',
  'RTTY-USB', 'DATA-FM', 'FM-N', 'DATA-USB', 'AM-N', 'C4FM',
]);

export type TuneAimSpot = {
  callsign: string;
  frequencyHz: number;
  mode: string;
  heading: number;
};

export function tuneAimSpot(
  station: { callsign: string; frequency?: string; mode?: string },
  bearing: number,
): TuneAimSpot {
  const mhz = station.frequency?.trim();
  const mode = station.mode?.trim().toUpperCase() === 'CW' ? 'CW-U' : station.mode?.trim().toUpperCase();
  if (!mhz || !/^[0-9]{1,3}(\.[0-9]{1,6})?$/.test(mhz) || !mode || !YAESU_MODES.has(mode)) {
    throw new Error('This spot needs a frequency in MHz and a supported radio mode.');
  }
  const frequencyHz = Math.round(Number(mhz) * 1_000_000);
  if (frequencyHz < 30_000 || frequencyHz > 470_000_000 || !Number.isFinite(bearing)) {
    throw new Error('The spot frequency or bearing is outside the supported range.');
  }
  return { callsign: station.callsign, frequencyHz, mode, heading: Math.round(bearing) % 360 };
}

export function previewCompanion(code: string): Promise<string> {
  return requestCompanion(code, 'preview-test', {
    callsign: 'RDI TEST', frequencyHz: 27_405_000, mode: 'USB', heading: 120,
  });
}

export function contactCompanion(code: string, spot?: TuneAimSpot): Promise<string> {
  return requestCompanion(code, spot ? 'tune-aim' : 'status', spot);
}

async function requestCompanion(
  code: string,
  endpoint: 'status' | 'tune-aim' | 'preview-test',
  spot?: TuneAimSpot,
): Promise<string> {
  const options: RequestInit & { targetAddressSpace: 'loopback' } = {
    method: spot ? 'POST' : 'GET',
    mode: 'cors',
    credentials: 'omit',
    targetAddressSpace: 'loopback',
    headers: {
      Authorization: `Bearer ${code}`,
      ...(spot ? { 'Content-Type': 'application/json' } : {}),
    },
    body: spot ? JSON.stringify(spot) : undefined,
    signal: AbortSignal.timeout(spot ? 26_000 : 6_000),
  };
  let response: Response;
  try {
    response = await fetch(`${COMPANION}/${endpoint}`, options);
  } catch {
    if (endpoint === 'preview-test') {
      throw new Error('Preview test needs the updated Companion and an active Map link.');
    }
    if (spot) throw new Error('No reply from the Companion. Check its display and the radio before trying again.');
    throw new Error('Could not reach the Companion. Start Map link and allow local device access if Firefox asks.');
  }
  if (endpoint === 'preview-test' && response.status === 404) {
    throw new Error('Update the Companion to use Preview test.');
  }
  const result = await response.json() as { message?: string };
  if (!response.ok) throw new Error(result.message ?? 'The Companion declined the request.');
  return result.message ?? 'Companion connected.';
}
