// Local file access is opt-in. Never serialize a handle into the book itself.
export const projectTypes = [{ description: 'Patchouli 工程', accept: { 'application/json': ['.phbook', '.phbooks'] } }];
export const isBook = name => /\.phbooks?$/i.test(name);
export const projectName = p => `${p.modid}-${p.bookId}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.phbook';

export async function existingBook(directory, name) {
  for (const candidate of [name, name + 's']) {
    try { return await directory.getFileHandle(candidate); }
    catch (error) { if (error.name !== 'NotFoundError') throw error; }
  }
  return null;
}

export async function writeBook(handle, text) {
  if (!isBook(handle.name)) throw Error('请选择 .phbook 或 .phbooks 工程文件');
  const stream = await handle.createWritable();
  try {
    await stream.write(text);
    await stream.close();
  } catch (error) {
    try { await stream.abort(); } catch { /* Stream may already be closed. */ }
    throw error;
  }
}

// Keep the preference bound to a specific file, not just its name. On file://
// some browsers disable IndexedDB; in that case remember it for this tab only.
export async function preference(handle, enabled) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('patchouli-helper:file-settings', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('overwrite');
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('设置数据库不可用'));
    req.onsuccess = () => resolve(req.result);
  });
  try {
    const saved = await new Promise((resolve, reject) => {
      const tx = db.transaction('overwrite', enabled === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('overwrite');
      const request = enabled === undefined ? store.get(handle.name) : enabled ? store.put(handle, handle.name) : store.delete(handle.name);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
    return enabled === undefined && !!saved && await handle.isSameEntry(saved);
  } finally { db.close(); }
}

export function createProjectFiles({ api, ask, download, remember = preference }) {
  let directory, binding, busy = false;
  function bind(project, handle, file) {
    binding = handle && isBook(handle.name) ? {project, handle, stamp: file?.lastModified, size: file?.size} : null;
  }
  async function save(project, options = {}) {
    if (busy) return;
    busy = true;
    try {
      const name = projectName(project);
      const text = JSON.stringify(project, null, 2);
      if (!api.showSaveFilePicker) {
        download(text, name);
        return { downloaded: true, text };
      }
      let handle, auto = false;
      const current = binding?.project === project ? binding : null;
      if (!options.as && current) handle = current.handle;
      else if (!options.as && api.showDirectoryPicker) {
        directory ||= await api.showDirectoryPicker({id: 'phbooks', mode: 'readwrite'});
        handle = await existingBook(directory, name);
        if (!handle) {
          // Check again after confirmation in case another app created the file.
          const choice = await ask({directory: directory.name, name, create: true});
          if (!choice) return;
          if (choice.action === 'create') {
            handle = await existingBook(directory, name);
            if (!handle) {
              handle = await directory.getFileHandle(name, {create:true});
              if (!(await handle.getFile()).size) return await finish(handle, false);
            }
          }
        }
      }
      if (handle) {
        const file = await handle.getFile();
        const changed = current && (current.stamp !== file.lastModified || current.size !== file.size);
        auto = current ? current.auto ?? await remember(handle).catch(() => false) : false;
        if (!auto || changed || options.confirm) {
          const choice = await ask({name:handle.name, directory:current ? '' : directory?.name, changed, auto});
          if (!choice) return;
          if (choice.action === 'as') handle = null;
          else {
            auto = choice.auto;
            const latest = await handle.getFile();
            if (latest.lastModified !== file.lastModified || latest.size !== file.size) throw Error('文件又被修改，请重新保存');
          }
        }
      }
      if (!handle) {
        handle = await api.showSaveFilePicker({id:'phbooks', suggestedName: current?.handle.name || name,
          startIn: current?.handle || directory, types:projectTypes});
        auto = false;
      }
      return await finish(handle, auto);
      async function finish(destination, overwrite) {
        await writeBook(destination, text);
        const file = await destination.getFile();
        binding = {project, handle:destination, stamp:file.lastModified, size:file.size, auto:overwrite};
        const temporary = await remember(destination, overwrite).then(() => false, () => true);
        return {name:destination.name, text, temporary:temporary && overwrite};
      }
    } finally { busy = false; }
  }
  return { bind, save, resetDirectory() { directory = null; binding = null; } };
}
