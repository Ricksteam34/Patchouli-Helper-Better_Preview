import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProjectFiles, writeBook} from '../web/js/project-files.js';

function setup() {
  const project = {modid:'mod', bookId:'guide'};
  function file(name) {
    return {name, stamp:1, data:'original',
      async getFile() { return {lastModified:this.stamp, size:this.data.length}; },
      async createWritable() { let value; return {write:async text => {value=text;}, close:async () => {this.data=value; this.stamp++;}}; }};
  }
  const original = file('mod-guide.phbooks'), copy = file('copy.phbook');
  const asks = [], choices = [];
  const api = {showSaveFilePicker:async () => copy, showDirectoryPicker:async () => ({name:'books', async getFileHandle(name) {
    if (original.name === name) return original;
    throw new DOMException('missing','NotFoundError');
  }})};
  const files = createProjectFiles({api, ask:async info => {asks.push(info); return choices.shift();}, remember:async () => false});
  return {files, api, project, original, copy, asks, choices};
}

test('plural extension, cancellation, default overwrite and external modification guard', async () => {
  const {files,project,original,asks,choices} = setup();
  await files.save(project);
  assert.equal(original.data,'original');
  choices.push({action:'overwrite',auto:true});
  await files.save(project);
  project.title='updated';
  await files.save(project);
  assert.equal(asks.length,2);
  assert.deepEqual(JSON.parse(original.data),project);
  original.stamp++;
  await files.save(project);
  assert.equal(asks.at(-1).changed,true);
});

test('save as rebinds the destination and leaves original intact', async () => {
  const {files,project,original,copy,asks,choices} = setup();
  files.bind(project,original,await original.getFile());
  choices.push({action:'as'});
  await files.save(project);
  assert.equal(original.data,'original');
  assert.deepEqual(JSON.parse(copy.data),project);
  await files.save(project);
  assert.equal(asks.at(-1).name,copy.name);
});

test('write failure aborts the stream and a JSON import cannot be overwritten',async () => {
  let aborted=false;
  await assert.rejects(writeBook({name:'book.json'},'{}'),/phbook/);
  await assert.rejects(writeBook({name:'book.phbook',createWritable:async () => ({write(){throw Error('disk');},abort(){aborted=true;}})},'{}'),/disk/);
  assert.equal(aborted,true);
});
