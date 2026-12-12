/* =========================================================================
 * zip.js — 무압축(STORE) ZIP 작성기 + 데모 영수증 이미지 생성
 * -------------------------------------------------------------------------
 * · 외부 라이브러리 없이 순수 JS로 ZIP(Store 방식)을 만듭니다.
 * · CRC32, 로컬 파일 헤더, 중앙 디렉터리, EOCD를 직접 구성합니다.
 * · 데모 영수증 원본은 canvas로 그린 PNG(한글 텍스트 포함)를 사용합니다.
 * · 실제 파일이 없는 데모 데이터도 ZIP 안에서 정상적으로 열립니다.
 * ========================================================================= */
(function (global) {
  'use strict';

  var TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function enc(text) {
    return new TextEncoder().encode(text);
  }

  function dosDateTime(date) {
    var d = date || new Date();
    var year = Math.max(1980, d.getFullYear());
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var day = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: day };
  }

  function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
  function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }

  /* files: [{ name, data: Uint8Array|string }] → Blob */
  function create(files, when) {
    var dt = dosDateTime(when || new Date());
    var locals = [];
    var centrals = [];
    var offset = 0;

    (files || []).forEach(function (f) {
      var nameBytes = enc(String(f.name || 'file.txt').replace(/[\\/:*?"<>|]/g, '_'));
      var data = typeof f.data === 'string' ? enc(f.data) : f.data;
      if (!data) { data = new Uint8Array(0); }
      if (!(data instanceof Uint8Array)) { data = new Uint8Array(data); }
      var crc = crc32(data);

      var local = [].concat(
        u32(0x04034b50),          /* local file header signature */
        u16(20),                  /* version needed */
        u16(0x0800),              /* flags: UTF-8 파일명 */
        u16(0),                   /* method: store */
        u16(dt.time), u16(dt.date),
        u32(crc), u32(data.length), u32(data.length),
        u16(nameBytes.length), u16(0)
      );
      var localHeader = new Uint8Array(local.length + nameBytes.length);
      localHeader.set(local, 0);
      localHeader.set(nameBytes, local.length);
      locals.push(localHeader, data);

      var central = [].concat(
        u32(0x02014b50),          /* central directory signature */
        u16(20), u16(20),
        u16(0x0800),
        u16(0),
        u16(dt.time), u16(dt.date),
        u32(crc), u32(data.length), u32(data.length),
        u16(nameBytes.length), u16(0), u16(0),
        u16(0), u16(0),
        u32(0),
        u32(offset)
      );
      var centralHeader = new Uint8Array(central.length + nameBytes.length);
      centralHeader.set(central, 0);
      centralHeader.set(nameBytes, central.length);
      centrals.push(centralHeader);

      offset += localHeader.length + data.length;
    });

    var centralSize = centrals.reduce(function (a, b) { return a + b.length; }, 0);
    var eocd = new Uint8Array([].concat(
      u32(0x06054b50),
      u16(0), u16(0),
      u16(centrals.length), u16(centrals.length),
      u32(centralSize), u32(offset),
      u16(0)
    ));

    var parts = locals.concat(centrals, [eocd]);
    return new Blob(parts, { type: 'application/zip' });
  }

  function bytesFromDataURL(dataURL) {
    var base64 = String(dataURL || '').split(',')[1] || '';
    var bin = global.atob(base64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { out[i] = bin.charCodeAt(i); }
    return out;
  }

  /* 데모 영수증 이미지(PNG, 595x842 A4 비율) */
  function makeReceiptPng(lines, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      try {
        var canvas = document.createElement('canvas');
        canvas.width = 595;
        canvas.height = 842;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 595, 842);
        ctx.fillStyle = '#137a76';
        ctx.fillRect(0, 0, 595, 96);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 24px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
        ctx.fillText('영수증 · 지출증빙', 40, 56);
        ctx.font = '600 14px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillText('메티스경영연구소 · 기업교육 운영 포털 (데모 발급)', 40, 80);

        var y = 150;
        (lines || []).forEach(function (line) {
          var isRule = line === '---';
          if (isRule) {
            ctx.strokeStyle = '#cfe3df';
            ctx.beginPath(); ctx.moveTo(40, y - 10); ctx.lineTo(555, y - 10); ctx.stroke();
            return;
          }
          ctx.fillStyle = '#1e293b';
          ctx.font = '600 16px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
          ctx.fillText(String(line), 40, y);
          y += 34;
        });

        ctx.fillStyle = '#5f757c';
        ctx.font = '500 12px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
        ctx.fillText('본 파일은 데모 데이터로 생성된 예시 영수증입니다. 실제 증빙이 아닙니다.', 40, 790);

        resolve(bytesFromDataURL(canvas.toDataURL('image/png')));
      } catch (e) {
        resolve(enc('영수증 (데모) — 이미지 생성 실패\n' + (lines || []).join('\n')));
      }
    });
  }

  global.PortalZip = {
    crc32: crc32,
    create: create,
    bytesFromDataURL: bytesFromDataURL,
    makeReceiptPng: makeReceiptPng,
    enc: enc
  };
})(window);
