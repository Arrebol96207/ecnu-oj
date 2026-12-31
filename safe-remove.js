'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Node 24 on Windows can return without deleting when fs.rmSync receives a path
// containing non-ASCII characters. Traverse explicitly with lstat/readdir/unlink/rmdir.
function removeTree(target) {
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
  if (stat.isSymbolicLink()) {
    fs.unlinkSync(target);
    return true;
  }
  if (!stat.isDirectory()) {
    fs.unlinkSync(target);
    return true;
  }
  for (const name of fs.readdirSync(target)) {
    removeTree(path.join(target, name));
  }
  fs.rmdirSync(target);
  return true;
}

function removeFile(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

module.exports = { removeTree, removeFile };
