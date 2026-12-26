// The person's own files over WebDAV: the newest recordings, reading one, and saving a text beside it.
import { getCurrentUser, getRequestToken } from '@nextcloud/auth';
import { generateRemoteUrl } from '@nextcloud/router';

export type Found = { path: string; name: string; folder: string; size: number; changed: Date; mime: string };
const user = () => getCurrentUser()?.uid ?? '';
const root = () => `${generateRemoteUrl('dav')}/files/${encodeURIComponent(user())}`;
const encoded = (path: string) => path.split('/').map(encodeURIComponent).join('/');
export const address = (path: string) => root() + encoded(path);
const dav = (url: string, init: RequestInit = {}) => fetch(url, { ...init, credentials: 'same-origin', headers: { requesttoken: getRequestToken() ?? '', ...init.headers } });

const DAV = 'DAV:';
export async function newest(limit = 12): Promise<Found[]> {
  const like = (kind: string) => `<d:like><d:prop><d:getcontenttype/></d:prop><d:literal>${kind}/%</d:literal></d:like>`;
  const escaped = user().replace(/[<>&"']/g, sign => `&#${sign.charCodeAt(0)};`);
  const reply = await dav(`${generateRemoteUrl('dav')}/`, {
    method: 'SEARCH', headers: { 'Content-Type': 'text/xml' },
    body: `<?xml version="1.0"?><d:searchrequest xmlns:d="DAV:"><d:basicsearch><d:select><d:prop><d:getcontenttype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:select><d:from><d:scope><d:href>/files/${escaped}</d:href><d:depth>infinity</d:depth></d:scope></d:from><d:where><d:or>${like('audio')}${like('video')}</d:or></d:where><d:orderby><d:order><d:prop><d:getlastmodified/></d:prop><d:descending/></d:order></d:orderby><d:limit><d:nresults>${limit}</d:nresults></d:limit></d:basicsearch></d:searchrequest>`,
  });
  if (!reply.ok) throw new Error(`SEARCH ${reply.status}`);
  const answer = new DOMParser().parseFromString(await reply.text(), 'application/xml');
  const start = `/files/${user()}/`;
  return [...answer.getElementsByTagNameNS(DAV, 'response')].map(entry => {
    const said = (name: string) => entry.getElementsByTagNameNS(DAV, name)[0]?.textContent ?? '';
    const href = decodeURIComponent(said('href')), path = '/' + href.slice(href.indexOf(start) + start.length);
    return { path, name: path.slice(path.lastIndexOf('/') + 1), folder: path.slice(0, path.lastIndexOf('/')) || '/', size: Number(said('getcontentlength')), changed: new Date(said('getlastmodified')), mime: said('getcontenttype') };
  });
}

/** The whole file, told in bytes as it arrives. */
export async function read(path: string, arrived: (bytes: number, all: number) => void, signal: AbortSignal): Promise<File> {
  const reply = await dav(address(path), { signal });
  if (!reply.ok || !reply.body) throw new Error(`GET ${reply.status}`);
  const all = Number(reply.headers.get('Content-Length')) || 0, reader = reply.body.getReader(), pieces: Blob[] = [];
  let bytes = 0, part: Uint8Array<ArrayBuffer>[] = [], held = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) { part.push(value as Uint8Array<ArrayBuffer>); held += value.length; bytes += value.length; arrived(bytes, all); }
    // In blobs, which a browser may keep on the disk: a two-hour video does not have to fit in memory.
    if (held > 16e6 || done) { if (part.length) pieces.push(new Blob(part)); part = []; held = 0; }
    if (done) break;
  }
  return new File(pieces, path.slice(path.lastIndexOf('/') + 1), { type: reply.headers.get('Content-Type') ?? '' });
}

export const OWN_FOLDER = '/Yap';
/** Saves a text under a name nobody has yet: a file that is already there is never written over. */
async function put(folder: string, name: string, ending: string, text: string): Promise<{ path: string; id: string } | number> {
  for (let count = 1; count < 100; count++) {
    const path = `${folder === '/' ? '' : folder}/${name}${count > 1 ? ` (${count})` : ''}.${ending}`;
    const reply = await dav(address(path), { method: 'PUT', body: new Blob([text], { type: 'text/plain;charset=utf-8' }), headers: { 'If-None-Match': '*' } });
    if (reply.ok) return { path, id: String(parseInt(reply.headers.get('OC-FileId') ?? '', 10) || '') };
    if (reply.status !== 412) return reply.status;
  }
  return 412;
}
/** Beside the recording; where that folder is not the person's to write in, in a folder of their own. */
export async function save(folder: string | null, name: string, ending: string, text: string): Promise<{ path: string; id: string }> {
  const clean = name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 200) || 'Yap';
  const beside = folder === null ? 403 : await put(folder, clean, ending, text);
  if (typeof beside === 'object') return beside;
  await dav(address(OWN_FOLDER), { method: 'MKCOL' }); // 405 where it is there already
  const own = await put(OWN_FOLDER, clean, ending, text);
  if (typeof own === 'object') return own;
  throw new Error(`PUT ${own}`);
}
