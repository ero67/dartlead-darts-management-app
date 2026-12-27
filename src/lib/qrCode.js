import { encode } from 'uqr';

// Quiet zone the QR standard asks for: scanners fail without it.
const BORDER = 4;

// The code as rows of on/off cells: { size, data }.
export const modulesOf = (value) => encode(value, { ecc: 'M', border: BORDER });

// The code with a title above and a line below, as a PNG to print or send.
export function qrPosterBlob(value, { title, caption }) {
  const qr = modulesOf(value);
  const width = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 1500;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.textAlign = 'center';
  // Long names shrink instead of being cut off.
  const line = (text, y, weight, px) => {
    ctx.font = `${weight} ${px}px "Geist Variable", sans-serif`;
    const fit = Math.min(1, (width - 120) / ctx.measureText(text).width);
    ctx.font = `${weight} ${Math.floor(px * fit)}px "Geist Variable", sans-serif`;
    ctx.fillText(text, width / 2, y);
  };
  line(title, 160, 700, 88);
  line(caption, 1400, 500, 56);
  const cell = Math.floor(1080 / qr.size);
  const left = Math.floor((width - cell * qr.size) / 2);
  qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) ctx.fillRect(left + x * cell, 220 + y * cell, cell, cell); }));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('QR image failed'))), 'image/png');
  });
}
