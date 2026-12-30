// Atomic replacement of either source group keeps the other group mounted.
import { mountPack } from './modpack.js';

export function createCatalogResources() {
  let folders = [], cores = [], index = null;
  return {
    get index() { return index; },
    get sources() { return { folders: folders.length, cores: cores.map(file => file.name) }; },
    async replace(group, files, progress) {
      if (!['folder', 'core'].includes(group)) throw Error('未知资源来源');
      const nextFolders = group === 'folder' ? Array.from(files) : folders;
      const nextCores = group === 'core' ? Array.from(files) : cores;
      const nextIndex = nextFolders.length || nextCores.length
        ? await mountPack(nextFolders, progress, {coreFiles: nextCores}) : null;
      if (nextIndex && !nextIndex.stats.items && !nextIndex.stats.recipes) {
        throw Error(`未发现可索引的物品或配方（${nextIndex.stats.errors} 处读取异常），已保留原挂载。`);
      }
      folders = nextFolders;
      cores = nextCores;
      index = nextIndex;
      return index;
    },
  };
}
