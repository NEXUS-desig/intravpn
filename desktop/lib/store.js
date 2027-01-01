'use strict';
/** 极简 JSON 持久化：配置、账号会话、设备密钥都存这里。 */
const fs = require('fs');
const path = require('path');

class Store {
  constructor(file) {
    this.file = file;
    this.data = {};
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) {
      this.data = {};
    }
  }

  get(key, def) {
    return this.data[key] === undefined ? def : this.data[key];
  }

  set(key, value) {
    this.data[key] = value;
    this.save();
  }

  remove(key) {
    delete this.data[key];
    this.save();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[store] 保存失败:', err.message);
    }
  }
}

module.exports = { Store };
