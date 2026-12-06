/* PADUKA - pembuat QR Code mini (mode byte, koreksi galat L, versi 1-10).
   Dipakai untuk QR pada Bukti Pendaftaran dan pembayaran QRIS (simulasi). */
const QR = (() => {
  const ECC = [7,10,15,20,26,18,20,24,30,18];      // codeword ECC per blok, versi 1-10
  const NBLK = [1,1,1,1,1,2,2,2,2,4];              // jumlah blok, versi 1-10
  const rawModules = v => {
    let r = (16*v+128)*v+64;
    if (v >= 2) { const n = Math.floor(v/7)+2; r -= (25*n-10)*n-55; if (v >= 7) r -= 36; }
    return r;
  };
  const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const rsDiv = n => { const r = new Array(n).fill(0); r[n-1] = 1; let root = 1;
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gfMul(r[j], root); if (j+1 < n) r[j] ^= r[j+1]; } root = gfMul(root, 2); } return r; };
  const rsRem = (data, div) => { const r = new Array(div.length).fill(0);
    for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => r[i] ^= gfMul(c, f)); } return r; };
  const bit = (x, i) => ((x >>> i) & 1) !== 0;

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 1;
    for (; ver <= 10; ver++) {
      const cap = Math.floor(rawModules(ver)/8) - ECC[ver-1]*NBLK[ver-1];
      if (bytes.length + 2 + (ver > 9 ? 1 : 0) <= cap) break;
    }
    if (ver > 10) throw new Error('Teks terlalu panjang untuk QR');
    const size = ver*4+17;
    const dataCap = Math.floor(rawModules(ver)/8) - ECC[ver-1]*NBLK[ver-1];
    // --- bit data
    const bits = []; const put = (v, n) => { for (let i = n-1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, ver > 9 ? 16 : 8); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, dataCap*8 - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let pad = 0xEC; bits.length < dataCap*8; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i+8).join(''), 2));
    // --- ECC + interleave
    const nb = NBLK[ver-1], el = ECC[ver-1], raw = Math.floor(rawModules(ver)/8);
    const shortN = nb - raw % nb, shortLen = Math.floor(raw/nb);
    const div = rsDiv(el), blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) {
      const d = data.slice(k, k + shortLen - el + (i < shortN ? 0 : 1)); k += d.length;
      const e = rsRem(d, div); if (i < shortN) d.push(0); blocks.push(d.concat(e));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= shortN) all.push(b[i]); });
    // --- matriks
    const m = Array.from({length: size}, () => new Array(size).fill(false));
    const fn = Array.from({length: size}, () => new Array(size).fill(false));
    const setF = (x, y, v) => { m[y][x] = v; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx+dx, y = cy+dy;
      if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d !== 2 && d !== 4); } };
    finder(3,3); finder(size-4,3); finder(3,size-4);
    if (ver > 1) {
      const n = Math.floor(ver/7)+2, step = Math.ceil((ver*4+4)/(n*2-2))*2, pos = [6];
      for (let p = size-7; pos.length < n; p -= step) pos.splice(1, 0, p);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n-1) || (i === n-1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(pos[i]+dx, pos[j]+dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    const formatBits = mask => { const d = (1 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) setF(8, i, bit(b, i)); setF(8, 7, bit(b, 6)); setF(8, 8, bit(b, 7)); setF(7, 8, bit(b, 8));
      for (let i = 9; i < 15; i++) setF(14-i, 8, bit(b, i));
      for (let i = 0; i < 8; i++) setF(size-1-i, 8, bit(b, i));
      for (let i = 8; i < 15; i++) setF(8, size-15+i, bit(b, i));
      setF(8, size-8, true); };
    formatBits(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const b = (ver << 12) | r;
      for (let i = 0; i < 18; i++) { const a = size-11 + i % 3, c = Math.floor(i/3); setF(a, c, bit(b, i)); setF(c, a, bit(b, i)); } }
    let i = 0;
    for (let right = size-1; right >= 1; right -= 2) { if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right-j, up = ((right+1) & 2) === 0, y = up ? size-1-vert : vert;
        if (!fn[y][x] && i < all.length*8) { m[y][x] = bit(all[i >>> 3], 7 - (i & 7)); i++; } } }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && (x+y) % 2 === 0) m[y][x] = !m[y][x];
    return m;
  }

  function svg(text, px = 120) {
    const m = encode(text), n = m.length, q = 2; let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x+q},${y+q}h1v1h-1z`;
    const t = n + q*2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Kode QR"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#0b1b3f"/></svg>`;
  }
  return { svg, encode };
})();
if (typeof module !== 'undefined') module.exports = QR;
