import { Mutex } from 'async-mutex';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { proto } from '../../WAProto/index.js';
import { initAuthCreds } from './auth-utils.js';
import { BufferJSON } from './generics.js';
// We need to lock files due to the fact that we are using async functions to read and write files
// https://github.com/WhiskeySockets/Baileys/issues/794
// https://github.com/nodejs/node/issues/26338
// Ref-counted per-file mutexes so fileLocks never leaks memory over long uptimes
const fileLocks = new Map();
const withFileLock = async (path, fn) => {
    let entry = fileLocks.get(path);
    if (!entry) {
        entry = { mutex: new Mutex(), refs: 0 };
        fileLocks.set(path, entry);
    }
    entry.refs += 1;
    try {
        return await entry.mutex.runExclusive(fn);
    }
    finally {
        entry.refs -= 1;
        if (entry.refs <= 0) {
            fileLocks.delete(path);
        }
    }
};
/**
 * stores the full authentication state in a single folder.
 * Far more efficient than singlefileauthstate
 *
 * Again, I wouldn't endorse this for any production level use other than perhaps a bot.
 * Would recommend writing an auth state for use with a proper SQL or No-SQL DB
 * */
export const useMultiFileAuthState = async (folder) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const writeData = async (data, file) => {
        const filePath = join(folder, fixFileName(file));
        return withFileLock(filePath, async () => {
            const payload = JSON.stringify(data, BufferJSON.replacer);
            const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
            try {
                await writeFile(tmpPath, payload);
                await rename(tmpPath, filePath);
            }
            catch {
                await unlink(tmpPath).catch(() => {});
                await writeFile(filePath, payload);
            }
        });
    };
    const readData = async (file) => {
        const filePath = join(folder, fixFileName(file));
        return withFileLock(filePath, async () => {
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const data = await readFile(filePath, { encoding: 'utf-8' });
                    return JSON.parse(data, BufferJSON.reviver);
                }
                catch (error) {
                    if (error?.code === 'ENOENT') {
                        return null;
                    }
                    if ((error?.code === 'EBUSY' || error?.code === 'EPERM') && attempt < 2) {
                        await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
                        continue;
                    }
                    return null;
                }
            }
            return null;
        });
    };
    const removeData = async (file) => {
        try {
            const filePath = join(folder, fixFileName(file));
            return await withFileLock(filePath, async () => {
                try {
                    await unlink(filePath);
                }
                catch {
                }
            });
        }
        catch { }
    };
    const folderInfo = await stat(folder).catch(() => { });
    if (folderInfo) {
        if (!folderInfo.isDirectory()) {
            throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`);
        }
    }
    else {
        await mkdir(folder, { recursive: true });
    }
    const fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-');
    const creds = (await readData('creds.json')) || initAuthCreds();
    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${type}-${id}.json`);
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            tasks.push(value ? writeData(value, file) : removeData(file));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            return writeData(creds, 'creds.json');
        }
    };
};
//# sourceMappingURL=use-multi-file-auth-state.js.map