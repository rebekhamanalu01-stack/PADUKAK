/* PADUKA – logika aplikasi (SPA tanpa framework) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const rp = n => 'Rp ' + Number(n).toLocaleString('id-ID');
const fmtDT = iso => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\./g, '.');
const fmtD = iso => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const rnd = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const firstName = n => (n || '').trim().split(/\s+/)[0] || '';
const ageMs = iso => Date.now() - new Date(iso).getTime();

const TAB_SCREENS = ['home', 'pesan', 'bantuan', 'akun', 'info', 'welcome', 'admin', 'adminlist'];
const ADMIN_SCREENS = ['admin', 'adminlist', 'adminview'];
const PROTECTED = ['datadiri', 'sekolah', 'dokumen', 'bayar', 'status', 'bukti', 'kwitansi'];
const METHODS = [
  { id: 'va_bca', nama: 'Virtual Account BCA', ket: 'Transfer bank', ikon: 'bank', pre: '80777' },
  { id: 'va_bni', nama: 'Virtual Account BNI', ket: 'Transfer bank', ikon: 'bank', pre: '8808' },
  { id: 'va_mandiri', nama: 'Virtual Account Mandiri', ket: 'Transfer bank', ikon: 'bank', pre: '88608' },
  { id: 'qris', nama: 'QRIS', ket: 'Semua e-wallet', ikon: 'card' },
  { id: 'gopay', nama: 'GoPay', ket: 'E-wallet', ikon: 'wallet' },
  { id: 'dana', nama: 'DANA', ket: 'E-wallet', ikon: 'wallet' }
];
const ui = { screen: 'welcome', stack: [], authTab: 'masuk', method: 'va_bca', jalur: null, faq: 1 };

/* ---------- Data helper ---------- */
const sess = () => DB.getSession();
const me = () => { const s = sess(); return s && s.userId ? DB.find('users', u => u.id === s.userId) : null; };
const isGuest = () => !me();
const isAdmin = () => { const u = me(); return !!u && u.role === 'admin'; };
const isTamu = () => { const s = sess(); return !!s && !!s.guest; };
const SCHOOL = () => DB.setting('nama_sekolah');
const peserta = () => DB.all('users').filter(u => u.role === 'peserta');
const applicant = uid => DB.find('applicants', a => a.user_id === uid);
const application = uid => DB.find('applications', a => a.user_id === uid);
const ensureApp = uid => application(uid) || DB.insert('applications', { user_id: uid, jalur: 'Zonasi', sekolah1_id: null, sekolah2_id: null, nomor_pendaftaran: null, status_verifikasi: 'Belum Diverifikasi', diverifikasi_pada: null, proses_mulai: null, updated_at: DB.nowISO() });
const docsOf = uid => DB.where('documents', d => d.user_id === uid);
const payOf = uid => {
  const p = DB.find('payments', x => x.user_id === uid);
  if (p && p.status === 'Menunggu Pembayaran' && new Date(p.kedaluwarsa_pada) < new Date()) DB.update('payments', p.id, { status: 'Kedaluwarsa' });
  return p;
};
const school = id => DB.find('schools', s => s.id === id);
const docsComplete = uid => DB.all('doc_types').filter(t => t.wajib).every(t => docsOf(uid).some(d => d.doc_type_id === t.id && d.status === 'Lengkap'));
const notify = (uid, judul, isi, tipe = 'info') => DB.insert('messages', { user_id: uid, judul, isi, tipe, dibaca: 0, dibuat_pada: DB.nowISO() });

function stepFlags(uid) {
  const ap = applicant(uid), app = application(uid), pay = payOf(uid);
  const ver = app && app.status_verifikasi === 'Terverifikasi';
  return [!!ap, !!(app && app.sekolah1_id), docsComplete(uid), !!(pay && pay.status === 'Lunas'), ver, ver && !!app.nomor_pendaftaran];
}
function prerequisites(uid) { const f = stepFlags(uid); return f[0] && f[1] && f[2]; }

function maybeStartVerification(uid) {
  const app = application(uid), pay = payOf(uid);
  if (app && app.status_verifikasi === 'Belum Diverifikasi' && pay && pay.status === 'Lunas' && docsComplete(uid)) {
    DB.update('applications', app.id, { status_verifikasi: 'Dalam Proses', proses_mulai: DB.nowISO() });
    notify(uid, 'Verifikasi berjalan', 'Berkas dan pembayaran Anda sedang diperiksa panitia.', 'verifikasi');
    return true;
  }
  return false;
}

function verifyApplication(uid) {
  const app = application(uid); if (!app) return;
  DB.update('applications', app.id, { status_verifikasi: 'Terverifikasi', nomor_pendaftaran: 'PDK-2027-' + rnd(6), diverifikasi_pada: DB.nowISO() });
  notify(uid, 'Verifikasi selesai', 'Seluruh berkas Anda telah lengkap dan dinyatakan valid.', 'verifikasi');
}
async function ensureAdmin() {
  if (DB.find('users', x => x.role === 'admin')) return;
  DB.insert('users', { nama: 'Administrator Panitia', email: 'admin@paduka.example', password_hash: await DB.hash('admin123'), role: 'admin', is_demo: 0, created_at: DB.nowISO() });
}

/* ---------- Simulasi proses di sisi panitia ---------- */
function tick() {
  const u = me(); if (!u || u.role === 'admin') return;
  let changed = false;
  docsOf(u.id).filter(d => d.status === 'Dalam Proses' && ageMs(d.diunggah_pada) > 2500).forEach(d => { DB.update('documents', d.id, { status: 'Lengkap' }); changed = true; });
  if (changed && docsComplete(u.id)) notify(u.id, 'Dokumen lengkap', 'Seluruh berkas wajib Anda telah diterima.', 'dokumen');
  if (maybeStartVerification(u.id)) changed = true;
  const app = application(u.id);
  // Akun demo diverifikasi otomatis (simulasi); akun pendaftar lain diverifikasi oleh admin.
  if (u.is_demo && app && app.status_verifikasi === 'Dalam Proses' && app.proses_mulai && ageMs(app.proses_mulai) > 5000) {
    verifyApplication(u.id);
    toast('Verifikasi selesai. Bukti Pendaftaran siap diunduh.'); changed = true;
  }
  if (changed && ['dokumen', 'status', 'home', 'bayar', 'pesan'].includes(ui.screen)) render();
}

/* ---------- Navigasi ---------- */
function go(name, opts = {}) {
  if (name === 'jadwal') name = 'info';                       // Jadwal sudah digabung ke Informasi
  if (isAdmin()) { if (!ADMIN_SCREENS.includes(name)) name = 'admin'; }
  else if (ADMIN_SCREENS.includes(name)) { toast('Halaman ini khusus admin'); name = sess() ? 'home' : 'welcome'; }
  if (isTamu() && ['info', 'pesan', 'akun'].includes(name)) name = 'home';   // tamu hanya Beranda & Bantuan
  if (name === 'home' && !sess()) name = 'welcome';
  if (PROTECTED.includes(name) && isGuest()) { toast('Masuk atau daftar akun terlebih dahulu'); name = 'auth'; ui.authTab = 'masuk'; }
  if (TAB_SCREENS.includes(name)) ui.stack = []; else if (!opts.replace && ui.screen !== name) ui.stack.push(ui.screen);
  ui.screen = name;
  if (name === 'sekolah') ui.jalur = null;
  render(); window.scrollTo(0, 0);
}
function back() { ui.screen = ui.stack.pop() || (isAdmin() ? 'adminlist' : sess() ? 'home' : 'welcome'); render(); window.scrollTo(0, 0); }

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

/* ---------- Komponen tampilan ---------- */
const topbar = (title, o = {}) => `<div class="topbar">${TAB_SCREENS.includes(ui.screen) ? '' : `<button class="iconbtn" data-act="back" aria-label="Kembali">${ic('back')}</button>`}<h2>${esc(title)}</h2></div>`;
const docIcon = t => ({ FOTO: 'user', LAIN: 'folder', KK: 'file', AKTA: 'file', IJAZAH: 'file' }[t.kode] || 'file');
const docPill = s => s === 'Lengkap' ? '<span class="pill green">Lengkap</span>' : s === 'Dalam Proses' ? '<span class="pill amber"><i class="spin"></i>Dalam Proses</span>' : '<span class="pill gray">Belum Diunggah</span>';
const errSlot = n => `<div class="err-msg" id="e-${n}"></div>`;
const when = iso => { const m = ageMs(iso) / 60000; if (m < 5) return 'Baru saja'; if (new Date(iso).toDateString() === new Date().toDateString()) return 'Hari ini'; if (m < 2880) return 'Kemarin'; return fmtD(iso); };

const ART = `<svg class="art" viewBox="0 0 240 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><ellipse cx="120" cy="100" rx="105" ry="85" fill="#e3ecff"/><rect x="38" y="42" width="88" height="112" rx="12" fill="#0a3cb5"/><rect x="48" y="54" width="68" height="90" rx="6" fill="#fff"/><g fill="none" stroke="#0a3cb5" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="m56 72 5 5 9-10M56 96l5 5 9-10M56 120l5 5 9-10"/></g><g stroke="#9db6f0" stroke-width="4" stroke-linecap="round"><path d="M78 72h28M78 96h28M78 120h28"/></g><circle cx="160" cy="84" r="20" fill="#f4c9a1"/><path d="M140 80c2-14 24-18 32-6-9-2-20-2-32 6z" fill="#3a2a22"/><path d="M122 154c2-26 18-36 38-36s36 10 38 36z" fill="#0a3cb5"/><circle cx="190" cy="124" r="13" fill="#f59e0b"/><path d="m184 124 4 4 8-8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* ---------- Tampilan layar ---------- */
const views = {
  welcome() {
    const bayar = +DB.setting('biaya_pendaftaran'), layan = +DB.setting('biaya_layanan');
    return `<section class="landing"><div class="wrap lp-hero"><div class="lp-text">
        <span class="pill blue">${esc(SCHOOL())} · Tahun Ajaran ${esc(DB.setting('tahun_ajaran'))}</span>
        <h1>Pendaftaran Peserta Didik Baru <em>Online Terpadu</em></h1>
        <p>Pendaftaran khusus untuk <b>${esc(SCHOOL())}</b>. Proses lebih mudah, transparan, dan tepercaya. Daftar dan wujudkan masa depan cerah melalui pendidikan berkualitas.</p>
        <div class="lp-cta"><button class="btn primary" data-act="auth" data-tab="masuk">${ic('user')} Masuk</button><button class="btn outline" data-act="auth" data-tab="daftar">Daftar Akun</button><button class="btn ghost" data-act="guest">Lanjut sebagai Tamu ${ic('chev')}</button></div>
      </div><div class="lp-art">${ART}</div></div></section>`;
  },

  auth() {
    const t = ui.authTab, adm = t === 'admin', masuk = t === 'masuk';
    const seg = `<div class="seg" role="tablist"><button class="${masuk ? 'on' : ''}" data-act="authtab" data-tab="masuk">Masuk</button><button class="${t === 'daftar' ? 'on' : ''}" data-act="authtab" data-tab="daftar">Daftar</button></div>`;
    let body;
    if (adm) body = `<form data-form="loginadmin" novalidate>
        <div class="guestbox"><div class="gh">${ic('shield')}<div><b>Khusus Panitia</b><span>Halaman admin hanya dapat dibuka dengan akun admin. Akun pendaftar tidak dapat masuk ke sini.</span></div></div></div>
        <label for="f-email">Email Admin</label><input class="field" id="f-email" name="email" type="email" placeholder="admin@paduka.example" autocomplete="username">${errSlot('email')}
        <label for="f-pass">Kata Sandi</label><input class="field" id="f-pass" name="password" type="password" placeholder="Kata sandi admin" autocomplete="current-password">${errSlot('password')}
        <div style="height:18px"></div><button class="btn primary" type="submit">${ic('lock')} Masuk sebagai Admin</button>
        <p class="hint">Akun admin demo: <b>admin@paduka.example</b> / <b>admin123</b></p></form>
        <button class="btn ghost" type="button" data-act="authtab" data-tab="masuk" style="margin-top:6px">← Kembali ke Masuk Pendaftar</button>`;
    else if (masuk) body = `${seg}<form data-form="login" novalidate>
        <label for="f-email">Email</label><input class="field" id="f-email" name="email" type="email" placeholder="nama@email.com" autocomplete="username">${errSlot('email')}
        <label for="f-pass">Kata Sandi</label><input class="field" id="f-pass" name="password" type="password" placeholder="Minimal 6 karakter" autocomplete="current-password">${errSlot('password')}
        <div style="height:18px"></div><button class="btn primary" type="submit">Masuk</button>
        <p class="hint">Untuk mencoba tampilan seperti mockup, kosongkan email dan sandi lalu tekan Masuk (akun demo).</p></form>
        <button class="btn ghost" type="button" data-act="authtab" data-tab="admin" style="margin-top:6px">${ic('lock')} Masuk sebagai Admin</button>`;
    else body = `${seg}<form data-form="register" novalidate>
        <label for="f-nama">Nama Lengkap</label><input class="field" id="f-nama" name="nama" placeholder="Nama sesuai ijazah" autocomplete="name">${errSlot('nama')}
        <label for="f-email">Email</label><input class="field" id="f-email" name="email" type="email" placeholder="nama@email.com" autocomplete="username">${errSlot('email')}
        <label for="f-pass">Kata Sandi</label><input class="field" id="f-pass" name="password" type="password" placeholder="Minimal 6 karakter" autocomplete="new-password">${errSlot('password')}
        <label for="f-pass2">Ulangi Kata Sandi</label><input class="field" id="f-pass2" name="password2" type="password" placeholder="Ketik ulang kata sandi" autocomplete="new-password">${errSlot('password2')}
        <div style="height:18px"></div><button class="btn primary" type="submit">Daftar Akun</button></form>`;
    return `${topbar(adm ? 'Masuk Admin' : masuk ? 'Masuk' : 'Daftar')}<div class="pad auth">${body}</div>`;
  },

  home() {
    const u = me();
    if (!u) {   // Lanjut sebagai Tamu: hanya Jadwal Penting dan Butuh Bantuan
      const sched = DB.all('schedules').sort((a, b) => a.urutan - b.urutan);
      return `<div class="dash"><div class="dash-main">
        <div class="hero-wrap"><div class="hero"><div class="hi">Halo,</div><div class="nm">Tamu</div><div class="sub">Anda melihat sebagai tamu · ${esc(SCHOOL())}</div></div></div>
        <div class="sec-head" style="margin-top:8px"><h3>Jadwal Penting</h3></div>
        ${sched.map(s => `<div class="list-item static">${ic('cal')}<span class="t"><b>${esc(s.judul)}</b><span>${esc(s.tanggal_teks)}</span></span></div>`).join('')}</div>
        <aside class="dash-side"><div class="card" style="margin-top:16px"><h3>Butuh bantuan?</h3><p class="hint" style="margin:0 0 12px">Lihat pertanyaan umum atau hubungi panitia PPDB.</p><button class="btn outline" data-act="tab" data-tab="bantuan">Pusat Bantuan</button></div></aside></div>`;
    }
    const flags = stepFlags(u.id);
    const k = flags.filter((_, i) => flags.slice(0, i + 1).every(Boolean)).length;
    const unread = DB.where('messages', m => m.user_id === u.id && !m.dibaca).length;
    const labels = ['Data Diri', 'Sekolah', 'Dokumen', 'Bayar', 'Verifikasi', 'Selesai'], icons = ['user', 'bank', 'upload', 'wallet', 'shield', 'check'];
    const tiles = [['datadiri', 'Data Diri', 'user'], ['sekolah', 'Sekolah & Jalur', 'bank'], ['dokumen', 'Unggah Dokumen', 'upload'], ['bayar', 'Pembayaran', 'wallet'], ['status', 'Status Verifikasi', 'shield'], ['bukti', 'Bukti Pendaftaran', 'card'], ['info', 'Informasi & Jadwal', 'info'], ['kwitansi', 'Kwitansi', 'receipt']];
    return `<div class="dash"><div class="dash-main">
      <div class="hero-wrap"><div class="hero"><div class="hi">Halo,</div><div class="nm">${esc(u.nama)}</div>
        <div class="sub">${k === 6 ? 'Pendaftaran Anda telah terverifikasi!' : 'Selamat melanjutkan pendaftaran di ' + esc(SCHOOL()) + '!'}</div></div>
        <button class="bell" data-act="tab" data-tab="pesan" aria-label="Notifikasi">${ic('bell')}${unread ? '<span class="dot"></span>' : ''}</button></div>
      <div class="card" style="margin-top:16px"><div class="prog-head"><b>Progres Pendaftaran</b><span>Langkah ${Math.min(k + 1, 6)} dari 6</span></div>
        <div class="steps">${labels.map((l, i) => `<div class="step ${i < k ? 'done' : i === k ? 'now' : ''}"><div class="dot">${ic(i < k ? 'check' : icons[i])}</div>${l}</div>`).join('')}</div></div>
      <div class="sec-head"><h3>Menu Layanan</h3></div>
      <div class="grid">${tiles.map(([id, l, i]) => `<button class="tile" data-act="go" data-to="${id}">${ic(i)}${l}</button>`).join('')}</div></div>
      <aside class="dash-side">
        <div class="card" style="margin-top:16px"><h3>Butuh bantuan?</h3><p class="hint" style="margin:0 0 12px">Lihat pertanyaan umum atau hubungi panitia PPDB.</p><button class="btn outline" data-act="tab" data-tab="bantuan">Pusat Bantuan</button></div></aside></div>`;
  },

  datadiri() {
    const u = me(), a = applicant(u.id) || {};
    const v = k => esc(a[k] ?? '');
    return `${topbar('Data Diri')}<form class="pad" data-form="datadiri" novalidate style="padding-top:0">
      <label for="d-nama">Nama Lengkap</label><input class="field" id="d-nama" name="nama_lengkap" value="${esc(a.nama_lengkap ?? u.nama)}" placeholder="Nama lengkap">${errSlot('nama_lengkap')}
      <label for="d-nisn">NISN (10 digit)</label><input class="field" id="d-nisn" name="nisn" inputmode="numeric" maxlength="10" value="${v('nisn')}" placeholder="0012345678">${errSlot('nisn')}
      <div class="row2"><div><label for="d-tl">Tempat Lahir</label><input class="field" id="d-tl" name="tempat_lahir" value="${v('tempat_lahir')}" placeholder="Kota/Kabupaten">${errSlot('tempat_lahir')}</div>
      <div><label for="d-tgl">Tanggal Lahir</label><input class="field" id="d-tgl" name="tanggal_lahir" type="date" value="${v('tanggal_lahir')}">${errSlot('tanggal_lahir')}</div></div>
      <label for="d-jk">Jenis Kelamin</label><select class="field" id="d-jk" name="jenis_kelamin"><option value="">Pilih jenis kelamin</option>${['Laki-laki', 'Perempuan'].map(x => `<option ${a.jenis_kelamin === x ? 'selected' : ''}>${x}</option>`).join('')}</select>${errSlot('jenis_kelamin')}
      <label for="d-al">Alamat</label><textarea class="field" id="d-al" name="alamat" placeholder="Jl. Contoh No. 1">${v('alamat')}</textarea>${errSlot('alamat')}
      <label for="d-ortu">Nama Orang Tua/Wali</label><input class="field" id="d-ortu" name="nama_ortu" value="${v('nama_ortu')}" placeholder="Nama orang tua atau wali">${errSlot('nama_ortu')}
      <label for="d-hp">No. HP</label><input class="field" id="d-hp" name="no_hp" type="tel" inputmode="tel" value="${v('no_hp')}" placeholder="081200000000">${errSlot('no_hp')}
      <div style="height:20px"></div><button class="btn primary" type="submit">Simpan Data Diri</button></form>`;
  },

  sekolah() {
    const u = me(), app = application(u.id) || {};
    const jalur = ui.jalur || app.jalur || 'Zonasi'; ui.jalur = jalur;
    const sc = DB.all('schools')[0];
    return `${topbar('Sekolah & Jalur')}<form class="pad" data-form="sekolah" novalidate style="padding-top:0">
      <label>Sekolah Tujuan</label><div class="card" style="display:flex;gap:12px;align-items:center">${ic('bank')}<div><b>${esc(sc.nama)}</b><div class="hint" style="margin:2px 0 0">Pendaftaran PADUKA hanya untuk sekolah ini.</div></div></div>
      <label>Jalur Pendaftaran</label><div class="chips">${['Zonasi', 'Afirmasi', 'Prestasi', 'Perpindahan'].map(j => `<button type="button" class="chip ${j === jalur ? 'on' : ''}" data-act="jalur" data-j="${j}">${j}</button>`).join('')}</div>
      <div style="height:20px"></div><button class="btn primary" type="submit">Simpan Pilihan</button></form>`;
  },

  dokumen() {
    const u = me(), docs = docsOf(u.id);
    return `${topbar('Unggah Dokumen')}<div class="pad" style="padding-top:0"><p class="hint" style="margin:0 0 12px">Format PDF, JPG, atau PNG. Ukuran maksimal 2 MB per berkas.</p>
      ${DB.all('doc_types').map(t => { const d = docs.find(x => x.doc_type_id === t.id);
        return `<div class="doc">${ic(docIcon(t))}<div class="t"><b>${esc(t.nama)}</b><span>${d ? esc(d.nama_file) : (t.wajib ? 'Belum ada berkas' : 'Belum ada berkas (opsional)')}</span></div>
          <div class="acts">${docPill(d ? d.status : '')}<button class="small" data-act="upload" data-id="${t.id}">${d ? 'Ganti' : 'Unggah'}</button>
          <input type="file" id="file-${t.id}" data-doc="${t.id}" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" hidden></div></div>`; }).join('')}
      <p class="hint">Berkas wajib: Kartu Keluarga, Akta Kelahiran, Ijazah/SKL, dan Pas Foto. Setelah diunggah, status berubah dari <b>Dalam Proses</b> menjadi <b>Lengkap</b> setelah diperiksa.</p></div>`;
  },

  info() {
    const bayar = +DB.setting('biaya_pendaftaran'), layan = +DB.setting('biaya_layanan');
    const steps = [['user', 'Data Diri'], ['bank', 'Sekolah & Jalur'], ['upload', 'Dokumen'], ['wallet', 'Bayar'], ['shield', 'Verifikasi'], ['check', 'Selesai']];
    const jad = DB.all('schedules').sort((a, b) => a.urutan - b.urutan);
    return `${topbar('Informasi & Jadwal PPDB')}<div class="pad" style="padding-top:0">
      <div class="card"><h3>Jadwal PPDB ${esc(SCHOOL())} · ${esc(DB.setting('tahun_ajaran'))}</h3><div class="mini-tl">${jad.map(s => `<div><b>${esc(s.judul)}</b><span>${esc(s.tanggal_teks)}</span></div>`).join('')}</div></div>
      <div class="card"><h3>Persyaratan Dokumen</h3><ul class="req" style="padding:0">${DB.all('doc_types').map(t => `<li>${ic(docIcon(t))}${esc(t.nama)}${t.wajib ? '' : '<span class="pill gray opt">Opsional</span>'}</li>`).join('')}</ul></div>
      <div class="card"><h3>Biaya Pendaftaran</h3><div class="kv"><span>Biaya Pendaftaran</span><span>${rp(bayar)}</span></div><div class="kv"><span>Biaya Layanan</span><span>${rp(layan)}</span></div><div class="kv total"><span>Total</span><span>${rp(bayar + layan)}</span></div>
        <p class="hint">Dibayar setelah dokumen diunggah, lewat transfer bank, e-wallet, atau QRIS.</p></div>
      <div class="card"><h3>Alur Pendaftaran</h3><ul class="req" style="padding:0">${steps.map(([i, l], n) => `<li>${ic(i)}${n + 1}. ${l}</li>`).join('')}</ul></div></div>`;
  },

  bayar() {
    const u = me(), pay = payOf(u.id);
    const bayar = +DB.setting('biaya_pendaftaran'), layan = +DB.setting('biaya_layanan'), total = bayar + layan;
    const rincian = `<div class="card"><h3>Rincian Biaya</h3><div class="kv"><span>Biaya Pendaftaran</span><span>${rp(bayar)}</span></div><div class="kv"><span>Biaya Layanan</span><span>${rp(layan)}</span></div><div class="kv total"><span>Total</span><span>${rp(total)}</span></div></div>`;
    const head = (pill) => `<div class="card total-card"><div><small>Total Pembayaran</small><strong>${rp(total)}</strong></div>${pill}</div>`;
    if (pay && pay.status === 'Lunas') {
      return `${topbar('Pembayaran')}<div class="pad" style="padding-top:0">${head('<span class="pill green">Lunas</span>')}${rincian}
        <div class="card success"><div class="ok">${ic('check')}</div><h3>Pembayaran Berhasil</h3>
          <div class="kv"><span>No. Transaksi</span><span>${esc(pay.no_transaksi)}</span></div><div class="kv"><span>Metode</span><span>${esc(METHODS.find(m => m.id === pay.metode).nama)}</span></div>
          <div class="kv"><span>Tanggal</span><span>${fmtDT(pay.dibayar_pada)}</span></div><div class="kv total"><span>Jumlah</span><span>${rp(pay.total)}</span></div></div>
        <div class="stack"><button class="btn outline" data-act="print-kwitansi">${ic('download')} Unduh Kwitansi</button></div></div>`;
    }
    if (pay && pay.status === 'Menunggu Pembayaran') {
      const m = METHODS.find(x => x.id === pay.metode), va = m.pre;
      return `${topbar('Pembayaran')}<div class="pad" style="padding-top:0">${head('<span class="pill amber">Menunggu Pembayaran</span>')}${rincian}
        <div class="card"><h3>Instruksi Pembayaran</h3><div class="kv"><span>Metode</span><span>${esc(m.nama)}</span></div><div class="kv"><span>Batas Waktu</span><span>${fmtDT(pay.kedaluwarsa_pada)}</span></div>
          ${va ? `<div class="vabox"><small>Nomor Virtual Account</small><strong>${esc(pay.kode_bayar)}</strong></div>`
            : `<div class="vabox"><small>Pindai kode QR dengan ${esc(m.nama)}</small><div class="qr">${QR.svg('PADUKA-PAY|' + pay.kode_bayar + '|' + pay.total, 170)}</div><strong style="display:block;font-size:13px;margin-top:6px">${esc(pay.kode_bayar)}</strong></div>`}
          <p class="hint">Pembayaran hanya simulasi: tidak ada uang yang dipindahkan.</p></div>
        <div class="stack"><button class="btn primary" data-act="pay-confirm">Saya Sudah Membayar (Simulasi)</button><button class="btn ghost" data-act="pay-change">Ganti Metode</button></div></div>`;
    }
    return `${topbar('Pembayaran')}<div class="pad" style="padding-top:0">${head(`<span class="pill gray">${pay && pay.status === 'Kedaluwarsa' ? 'Kedaluwarsa' : 'Belum Dibayar'}</span>`)}${rincian}
      <div class="card"><h3>Pilih Metode Pembayaran</h3>${METHODS.map(m => `<button class="method ${ui.method === m.id ? 'on' : ''}" data-act="pay-select" data-m="${m.id}">${ic(m.ikon)}<span class="t"><b>${m.nama}</b><span>${m.ket}</span></span><span class="radio"></span></button>`).join('')}</div>
      <div class="stack"><button class="btn primary" data-act="pay-start">Bayar Sekarang</button></div>
      <p class="hint" style="text-align:center">Dengan menekan tombol ini, kode pembayaran berlaku 24 jam. Pembayaran hanya simulasi.</p></div>`;
  },

  status() {
    const u = me(), app = application(u.id) || {}, docs = docsOf(u.id), pay = payOf(u.id);
    const st = app.status_verifikasi || 'Belum Diverifikasi';
    const cfg = st === 'Terverifikasi' ? ['ok', 'check', '', 'Selamat! Seluruh berkas Anda telah lengkap dan dinyatakan valid.']
      : st === 'Dalam Proses' ? ['wait', 'clock', 'wait', 'Berkas dan pembayaran Anda sedang diperiksa panitia. Mohon tunggu sebentar.']
      : ['no', 'shield', 'no', 'Lengkapi data diri, dokumen, dan pembayaran agar verifikasi dapat dimulai.'];
    return `${topbar('Status Verifikasi')}<div class="pad" style="padding-top:0"><div class="card"><div class="status-card"><div class="big ${cfg[0]}">${ic(cfg[1])}</div><div><small>Status Verifikasi</small><h2 class="${cfg[2]}">${st}</h2></div></div><p class="status-desc">${cfg[3]}</p></div>
      <div class="card" style="margin-top:14px"><h3>Ringkasan Berkas</h3>
        ${DB.all('doc_types').map(t => { const d = docs.find(x => x.doc_type_id === t.id); return `<div class="sum-row">${ic(docIcon(t))}<span class="n">${esc(t.nama)}</span>${docPill(d ? d.status : '')}</div>`; }).join('')}
        <div class="sum-row">${ic('wallet')}<span class="n">Pembayaran</span>${pay && pay.status === 'Lunas' ? '<span class="pill green">Lunas</span>' : pay && pay.status === 'Menunggu Pembayaran' ? '<span class="pill amber">Menunggu</span>' : '<span class="pill gray">Belum Dibayar</span>'}</div></div>
        ${st === 'Terverifikasi' ? buktiCard(u, app) : ''}</div>`;
  },

  bukti() {
    const u = me(), app = application(u.id) || {};
    if (app.status_verifikasi !== 'Terverifikasi') return `${topbar('Bukti Pendaftaran')}<div class="empty">${ic('card')}<h3>Bukti belum tersedia</h3><p>Bukti Pendaftaran muncul setelah verifikasi berkas dan pembayaran selesai.</p><button class="btn primary" data-act="go" data-to="status">Lihat Status Verifikasi</button></div>`;
    const ap = applicant(u.id) || {};
    return `${topbar('Bukti Pendaftaran')}<div class="pad" style="padding-top:0">${buktiCard(u, app)}
      <div class="card" style="margin-top:14px"><h3>Data Pendaftar</h3><div class="kv"><span>Nama</span><span>${esc(ap.nama_lengkap)}</span></div><div class="kv"><span>NISN</span><span>${esc(ap.nisn)}</span></div><div class="kv"><span>Jalur</span><span>${esc(app.jalur)}</span></div>
        <div class="kv"><span>Sekolah Tujuan</span><span>${esc(school(app.sekolah1_id)?.nama)}</span></div></div></div>`;
  },

  kwitansi() {
    const u = me(), pay = payOf(u.id);
    if (!pay || pay.status !== 'Lunas') return `${topbar('Kwitansi')}<div class="empty">${ic('receipt')}<h3>Belum ada kwitansi</h3><p>Kwitansi tersedia setelah pembayaran berstatus Lunas.</p><button class="btn primary" data-act="go" data-to="bayar">Ke Pembayaran</button></div>`;
    return `${topbar('Kwitansi')}<div class="pad" style="padding-top:0"><div class="card success"><div class="ok">${ic('check')}</div><h3>Pembayaran Lunas</h3>
      <div class="kv"><span>No. Transaksi</span><span>${esc(pay.no_transaksi)}</span></div><div class="kv"><span>Tanggal</span><span>${fmtDT(pay.dibayar_pada)}</span></div><div class="kv"><span>Metode</span><span>${esc(METHODS.find(m => m.id === pay.metode).nama)}</span></div>
      <div class="kv"><span>Biaya Pendaftaran</span><span>${rp(pay.biaya)}</span></div><div class="kv"><span>Biaya Layanan</span><span>${rp(pay.layanan)}</span></div><div class="kv total"><span>Total</span><span>${rp(pay.total)}</span></div></div>
      <div class="stack"><button class="btn primary" data-act="print-kwitansi">${ic('download')} Unduh PDF</button></div></div>`;
  },

  pesan() {
    const u = me();
    if (!u) return `<div class="topbar"><h2>Pesan</h2></div><div class="empty">${ic('chat')}<h3>Masuk untuk melihat pesan</h3><p>Notifikasi pendaftaran Anda akan muncul di sini.</p><button class="btn primary" data-act="auth" data-tab="masuk">Masuk</button></div>`;
    const ms = DB.where('messages', m => m.user_id === u.id).sort((a, b) => b.dibuat_pada.localeCompare(a.dibuat_pada));
    const mi = { verifikasi: 'check', pembayaran: 'wallet', sekolah: 'bank', data: 'user', dokumen: 'upload', info: 'bell' };
    return `<div class="topbar"><h2>Pesan</h2></div><div class="pad" style="padding-top:0">${ms.length ? ms.map(m => `<div class="msg ${m.dibaca ? '' : 'unread'}">${ic(mi[m.tipe] || 'bell')}<div><b>${esc(m.judul)}</b><p>${esc(m.isi)}</p><small>${when(m.dibuat_pada)}</small></div></div>`).join('') : '<div class="empty"><h3>Belum ada pesan</h3></div>'}</div>`;
  },

  bantuan() {
    return `<div class="topbar"><h2>Bantuan</h2></div><div class="pad" style="padding-top:0">
      ${DB.all('faqs').sort((a, b) => a.urutan - b.urutan).map(f => `<div class="faq ${ui.faq === f.id ? 'open' : ''}"><button data-act="faq" data-id="${f.id}">${esc(f.pertanyaan)}${ic(ui.faq === f.id ? 'minus' : 'plus')}</button><div class="ans">${esc(f.jawaban)}</div></div>`).join('')}
      <div class="card contact"><h3>Hubungi Panitia</h3><div class="kv">${ic('mail')}<span style="color:var(--ink)">${esc(DB.setting('email_panitia'))}</span></div><div class="kv">${ic('phone')}<span style="color:var(--ink)">${esc(DB.setting('telepon_panitia'))}</span></div></div></div>`;
  },

  akun() {
    const u = me();
    return `<div class="topbar"><h2>Akun</h2></div><div class="pad" style="padding-top:0"><div class="card profile"><div class="avatar">${u ? esc(u.nama[0].toUpperCase()) : 'T'}</div><div><b>${u ? esc(u.nama) : 'Tamu'}</b><span>${u ? esc(u.email) : '–'}</span></div></div>
      <div style="height:12px"></div>
      ${u ? `<button class="list-item danger" style="width:100%;margin:0" data-act="logout">${ic('logout')}<span class="t"><b>Keluar</b></span></button>` : `<button class="list-item danger" style="width:100%;margin:0" data-act="auth" data-tab="masuk">${ic('logout')}<span class="t"><b>Masuk / Daftar Akun</b></span></button>`}</div>`;
  },

  admin() {
    const users = peserta(), apps = DB.all('applications');
    const cnt = st => apps.filter(x => x.status_verifikasi === st && users.some(u => u.id === x.user_id)).length;
    const lunas = users.filter(u => { const p = payOf(u.id); return p && p.status === 'Lunas'; }).length;
    const stats = [['Total Pendaftar', users.length, 'user'], ['Pembayaran Lunas', lunas, 'wallet'], ['Menunggu Verifikasi', cnt('Dalam Proses'), 'clock'], ['Terverifikasi', cnt('Terverifikasi'), 'check']];
    const antre = users.filter(u => { const x = application(u.id); return x && x.status_verifikasi === 'Dalam Proses'; });
    return `<div class="topbar"><h2>Dasbor Admin</h2></div><div class="pad wide" style="padding-top:0">
      <p class="hint" style="margin:0 0 14px">${esc(SCHOOL())} · Tahun Ajaran ${esc(DB.setting('tahun_ajaran'))}</p>
      <div class="stats">${stats.map(([l, n, i]) => `<div class="stat">${ic(i)}<strong>${n}</strong><span>${l}</span></div>`).join('')}</div>
      <div class="sec-head"><h3>Menunggu Verifikasi</h3><button data-act="go" data-to="adminlist">Lihat Semua Pendaftar</button></div>
      ${antre.length ? antre.map(u => { const ap = applicant(u.id) || {}; return `<button class="list-item" data-act="adminview" data-id="${u.id}">${ic('user')}<span class="t"><b>${esc(ap.nama_lengkap || u.nama)}</b><span>NISN ${esc(ap.nisn || '–')}</span></span>${ic('chev', 'chev')}</button>`; }).join('') : '<div class="card"><p class="hint" style="margin:0">Tidak ada pendaftar yang menunggu verifikasi.</p></div>'}</div>`;
  },

  adminlist() {
    const f = ui.adminFilter || 'Semua', flt = ['Semua', 'Belum Diverifikasi', 'Dalam Proses', 'Terverifikasi'];
    const stOf = u => (application(u.id) || {}).status_verifikasi || 'Belum Diverifikasi';
    const rows = peserta().filter(u => f === 'Semua' || stOf(u) === f);
    const wajib = DB.all('doc_types').filter(t => t.wajib);
    const stPill = s => s === 'Terverifikasi' ? '<span class="pill green">Terverifikasi</span>' : s === 'Dalam Proses' ? '<span class="pill amber">Dalam Proses</span>' : '<span class="pill gray">Belum Diverifikasi</span>';
    const body = rows.map(u => {
      const ap = applicant(u.id) || {}, app = application(u.id) || {}, pay = payOf(u.id);
      const lengkap = wajib.filter(t => docsOf(u.id).some(d => d.doc_type_id === t.id && d.status === 'Lengkap')).length;
      const bayar = pay && pay.status === 'Lunas' ? '<span class="pill green">Lunas</span>' : pay && pay.status === 'Menunggu Pembayaran' ? '<span class="pill amber">Menunggu</span>' : '<span class="pill gray">Belum</span>';
      return `<tr><td><b>${esc(ap.nama_lengkap || u.nama)}</b><br><small>${esc(u.email)}</small></td><td>${esc(ap.nisn || '–')}</td><td>${esc(app.jalur || '–')}</td><td>${lengkap}/${wajib.length}</td><td>${bayar}</td><td>${stPill(stOf(u))}</td><td><button class="small" data-act="adminview" data-id="${u.id}">Detail</button></td></tr>`;
    }).join('');
    return `<div class="topbar"><h2>Data Pendaftar</h2></div><div class="pad wide" style="padding-top:0">
      <div class="chips" style="margin-bottom:14px">${flt.map(x => `<button type="button" class="chip ${x === f ? 'on' : ''}" data-act="adminfilter" data-f="${x}">${x}</button>`).join('')}</div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>NISN</th><th>Jalur</th><th>Dokumen</th><th>Pembayaran</th><th>Status</th><th></th></tr></thead><tbody>
      ${body || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">Belum ada data.</td></tr>'}</tbody></table></div></div>`;
  },

  adminview() {
    const u = DB.find('users', x => x.id === ui.adminId && x.role === 'peserta');
    if (!u) return `${topbar('Detail Pendaftar')}<div class="empty"><h3>Data tidak ditemukan</h3></div>`;
    const ap = applicant(u.id) || {}, app = application(u.id) || {}, docs = docsOf(u.id), pay = payOf(u.id), st = app.status_verifikasi || 'Belum Diverifikasi';
    const sc = school(app.sekolah1_id);
    const dd = [['Nama', ap.nama_lengkap || u.nama], ['Email', u.email], ['NISN', ap.nisn], ['Tempat, Tgl Lahir', ap.tempat_lahir ? ap.tempat_lahir + ', ' + (ap.tanggal_lahir ? fmtD(ap.tanggal_lahir) : '') : ''], ['Jenis Kelamin', ap.jenis_kelamin], ['Alamat', ap.alamat], ['Orang Tua/Wali', ap.nama_ortu], ['No. HP', ap.no_hp]];
    const payPill = pay && pay.status === 'Lunas' ? '<span class="pill green">Lunas</span>' : pay && pay.status === 'Menunggu Pembayaran' ? '<span class="pill amber">Menunggu</span>' : '<span class="pill gray">Belum Dibayar</span>';
    return `${topbar('Detail Pendaftar')}<div class="pad wide" style="padding-top:0"><div class="two-col">
      <div><div class="card"><h3>Data Diri</h3>${dd.map(([k, v]) => `<div class="kv"><span>${k}</span><span>${esc(v || '–')}</span></div>`).join('')}</div>
        <div class="card"><h3>Sekolah &amp; Jalur</h3><div class="kv"><span>Sekolah Tujuan</span><span>${esc(sc ? sc.nama : '–')}</span></div><div class="kv"><span>Jalur</span><span>${esc(app.jalur || '–')}</span></div></div></div>
      <div><div class="card"><h3>Berkas &amp; Pembayaran</h3>
        ${DB.all('doc_types').map(t => { const d = docs.find(x => x.doc_type_id === t.id); return `<div class="sum-row">${ic(docIcon(t))}<span class="n">${esc(t.nama)}</span>${docPill(d ? d.status : '')}</div>`; }).join('')}
        <div class="sum-row">${ic('wallet')}<span class="n">Pembayaran</span>${payPill}</div></div>
        <div class="card"><h3>Verifikasi</h3><div class="kv"><span>Status</span><span>${esc(st)}</span></div>
          ${app.nomor_pendaftaran ? `<div class="kv"><span>No. Pendaftaran</span><span>${esc(app.nomor_pendaftaran)}</span></div>` : ''}
          ${st === 'Dalam Proses' ? `<div class="stack"><button class="btn primary" data-act="admin-verify" data-id="${u.id}">${ic('shield')} Verifikasi Pendaftar</button></div>` : st === 'Belum Diverifikasi' ? '<p class="hint">Verifikasi dapat dilakukan setelah dokumen wajib lengkap dan pembayaran lunas.</p>' : ''}</div></div>
    </div></div>`;
  }
};

function buktiCard(u, app) {
  const ap = applicant(u.id) || {};
  return `<div class="bukti"><h3>Bukti Pendaftaran</h3><div class="row"><div class="nomor"><small>Nomor Pendaftaran</small><div class="no">${esc(app.nomor_pendaftaran)}</div></div>
    <div class="qrbox">${QR.svg('PADUKA|' + app.nomor_pendaftaran + '|' + (ap.nisn || ''), 84)}</div></div>
    <p class="note">Simpan bukti pendaftaran ini sebagai referensi Anda.</p><button class="btn" data-act="print-bukti">${ic('download')} Unduh PDF</button></div>`;
}

/* ---------- Render ---------- */
function render() {
  const name = ui.screen;
  $('#screen').innerHTML = `<div class="view ${name === 'welcome' ? '' : 'wrap page'}">${views[name]()}</div>`;
  const u = me(), unread = u ? DB.where('messages', m => m.user_id === u.id && !m.dibaca).length : 0;
  const adm = !!u && u.role === 'admin', tamu = isTamu();
  const items = adm ? [['admin', 'Dasbor'], ['adminlist', 'Pendaftar']]
    : tamu ? [['home', 'Beranda'], ['bantuan', 'Bantuan']]
    : [['home', 'Beranda'], ['info', 'Informasi'], ...(u ? [['pesan', 'Pesan']] : []), ['bantuan', 'Bantuan'], ...(u ? [['akun', 'Akun']] : [])];
  const cur = name === 'welcome' ? 'home' : name === 'adminview' ? 'adminlist' : name;
  $('#tabbar').innerHTML = items.map(([id, l]) => `<button class="tab ${cur === id ? 'on' : ''}" data-act="tab" data-tab="${id}">${l}${id === 'pesan' && unread ? `<span class="badge">${unread}</span>` : ''}</button>`).join('')
    + (u ? `<button class="btn primary nav-cta" data-act="logout">Keluar</button>` : `<button class="tab nav-login" data-act="auth" data-tab="masuk">Masuk</button><button class="btn primary nav-cta" data-act="auth" data-tab="daftar">Daftar</button>`);
  $('#tabbar').classList.remove('open'); $('#burger').setAttribute('aria-expanded', 'false');
  $('#ftMail').textContent = DB.setting('email_panitia');
  if (name === 'pesan' && u) DB.where('messages', m => m.user_id === u.id && !m.dibaca).forEach(m => DB.update('messages', m.id, { dibaca: 1 }));
}

/* ---------- Validasi form ---------- */
function showErrors(form, errs) {
  form.querySelectorAll('.err-msg').forEach(e => e.textContent = ''); form.querySelectorAll('.field').forEach(f => f.classList.remove('err'));
  Object.entries(errs).forEach(([k, m]) => { const e = form.querySelector('#e-' + k), f = form.querySelector(`[name="${k}"]`); if (e) e.textContent = m; if (f) f.classList.add('err'); });
  const first = form.querySelector('.field.err'); if (first) first.focus();
  return Object.keys(errs).length === 0;
}

const handlers = {
  async login(f) {
    const email = f.email.value.trim().toLowerCase(), pass = f.password.value, errs = {};
    let user;
    if (!email && !pass) user = DB.find('users', x => x.is_demo);
    else {
      if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Masukkan email yang valid';
      if (pass.length < 6) errs.password = 'Kata sandi minimal 6 karakter';
      if (!showErrors(f, errs)) return;
      user = DB.find('users', x => x.email === email);
      if (!user || user.password_hash !== await DB.hash(pass)) return showErrors(f, { password: 'Email atau kata sandi salah' });
    }
    if (user.role === 'admin') return showErrors(f, { email: 'Akun admin masuk lewat "Masuk sebagai Admin"' });
    DB.setSession({ userId: user.id }); ui.stack = []; go('home', { replace: true }); toast(`Selamat datang, ${firstName(user.nama)}!`);
  },
  async loginadmin(f) {
    const email = f.email.value.trim().toLowerCase(), pass = f.password.value, errs = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Masukkan email admin yang valid';
    if (!pass) errs.password = 'Kata sandi wajib diisi';
    if (!showErrors(f, errs)) return;
    const user = DB.find('users', x => x.email === email && x.role === 'admin');
    if (!user || user.password_hash !== await DB.hash(pass)) return showErrors(f, { password: 'Email atau kata sandi admin salah' });
    DB.setSession({ userId: user.id }); ui.stack = []; go('admin', { replace: true }); toast('Selamat datang, Admin!');
  },
  async register(f) {
    const nama = f.nama.value.trim(), email = f.email.value.trim().toLowerCase(), pass = f.password.value, errs = {};
    if (nama.length < 3) errs.nama = 'Nama minimal 3 karakter';
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Masukkan email yang valid';
    else if (DB.find('users', x => x.email === email)) errs.email = 'Email sudah terdaftar, silakan masuk';
    if (pass.length < 6) errs.password = 'Kata sandi minimal 6 karakter';
    if (f.password2.value !== pass) errs.password2 = 'Kata sandi tidak sama';
    if (!showErrors(f, errs)) return;
    const user = DB.insert('users', { nama, email, password_hash: await DB.hash(pass), role: 'peserta', is_demo: 0, created_at: DB.nowISO() });
    notify(user.id, 'Selamat datang di PADUKA', 'Lengkapi Data Diri, Pilihan Sekolah, dan Dokumen untuk melanjutkan pendaftaran.', 'info');
    DB.setSession({ userId: user.id }); ui.stack = []; go('home', { replace: true }); toast('Akun berhasil dibuat. Selamat datang!');
  },
  datadiri(f) {
    const g = n => f[n].value.trim(), errs = {};
    if (g('nama_lengkap').length < 3) errs.nama_lengkap = 'Nama lengkap wajib diisi';
    if (!/^\d{10}$/.test(g('nisn'))) errs.nisn = 'NISN harus 10 digit angka';
    if (!g('tempat_lahir')) errs.tempat_lahir = 'Wajib diisi';
    if (!g('tanggal_lahir')) errs.tanggal_lahir = 'Wajib diisi'; else if (new Date(g('tanggal_lahir')) > new Date()) errs.tanggal_lahir = 'Tanggal tidak valid';
    if (!g('jenis_kelamin')) errs.jenis_kelamin = 'Pilih jenis kelamin';
    if (g('alamat').length < 5) errs.alamat = 'Alamat wajib diisi';
    if (!g('nama_ortu')) errs.nama_ortu = 'Nama orang tua/wali wajib diisi';
    if (!/^(\+62|62|0)8\d{7,11}$/.test(g('no_hp').replace(/[\s-]/g, ''))) errs.no_hp = 'Nomor HP tidak valid (contoh 081200000000)';
    if (!showErrors(f, errs)) return;
    const u = me(), row = { nisn: g('nisn'), nama_lengkap: g('nama_lengkap'), tempat_lahir: g('tempat_lahir'), tanggal_lahir: g('tanggal_lahir'), jenis_kelamin: g('jenis_kelamin'), alamat: g('alamat'), nama_ortu: g('nama_ortu'), no_hp: g('no_hp'), updated_at: DB.nowISO() };
    const ex = applicant(u.id); if (ex) DB.update('applicants', ex.id, row); else DB.insert('applicants', { user_id: u.id, ...row });
    notify(u.id, 'Data diri tersimpan', 'Data diri Anda berhasil disimpan.', 'data');
    toast('Data diri tersimpan'); ui.stack = []; go('home', { replace: true });
  },
  sekolah(f) {
    const u = me(), app = ensureApp(u.id), sc = DB.all('schools')[0];
    DB.update('applications', app.id, { jalur: ui.jalur, sekolah1_id: sc.id, sekolah2_id: null, updated_at: DB.nowISO() });
    notify(u.id, 'Pilihan sekolah tersimpan', `Sekolah tujuan: ${sc.nama} (jalur ${ui.jalur})`, 'sekolah');
    toast('Pilihan sekolah tersimpan'); ui.stack = []; go('home', { replace: true });
  }
};

/* ---------- Pembayaran ---------- */
function payStart() {
  const u = me();
  if (!prerequisites(u.id)) return toast('Lengkapi Data Diri, Pilihan Sekolah, dan Dokumen terlebih dahulu');
  const m = METHODS.find(x => x.id === ui.method), bayar = +DB.setting('biaya_pendaftaran'), layan = +DB.setting('biaya_layanan');
  const row = { user_id: u.id, biaya: bayar, layanan: layan, total: bayar + layan, metode: m.id, kode_bayar: m.pre ? m.pre + rnd(10) : 'PDK-' + m.id.toUpperCase() + '-' + rnd(8), status: 'Menunggu Pembayaran', no_transaksi: null, kedaluwarsa_pada: new Date(Date.now() + 864e5).toISOString(), dibayar_pada: null, dibuat_pada: DB.nowISO() };
  const ex = DB.find('payments', p => p.user_id === u.id); if (ex) DB.update('payments', ex.id, row); else DB.insert('payments', row);
  toast('Kode pembayaran dibuat (berlaku 24 jam)'); render();
}
function payConfirm() {
  const u = me(), p = payOf(u.id); if (!p || p.status !== 'Menunggu Pembayaran') return;
  DB.update('payments', p.id, { status: 'Lunas', no_transaksi: 'TRX' + rnd(9), dibayar_pada: DB.nowISO() });
  notify(u.id, 'Pembayaran diterima', `Pembayaran ${rp(p.total)} berhasil. No. transaksi ${payOf(u.id).no_transaksi}`, 'pembayaran');
  maybeStartVerification(u.id); toast('Pembayaran berhasil (simulasi)'); render();
}

/* ---------- Unggah dokumen ---------- */
function handleFile(input) {
  const file = input.files[0]; if (!file) return;
  const ok = /\.(pdf|jpe?g|png)$/i.test(file.name) && /^(application\/pdf|image\/(jpeg|png))$/.test(file.type || 'application/pdf');
  if (!ok) return toast('Format harus PDF, JPG, atau PNG');
  if (file.size > 2 * 1024 * 1024) return toast('Ukuran berkas maksimal 2 MB');
  const u = me(), tid = +input.dataset.doc, ex = docsOf(u.id).find(d => d.doc_type_id === tid);
  const row = { nama_file: file.name, ukuran: file.size, mime: file.type, status: 'Dalam Proses', diunggah_pada: DB.nowISO() };
  if (ex) DB.update('documents', ex.id, row); else DB.insert('documents', { user_id: u.id, doc_type_id: tid, ...row });
  toast('Berkas diunggah, sedang diperiksa'); render();
}

/* ---------- Cetak PDF ---------- */
function printDoc(html) { $('#print-area').innerHTML = `<div class="pr-head"><img src="assets/logo.svg" alt=""><div><h1>PADUKA</h1><p>Pendaftaran Peserta Didik Baru Online Terpadu · ${esc(SCHOOL())} · Tahun Ajaran ${esc(DB.setting('tahun_ajaran'))}</p></div></div>${html}<p class="pr-foot">Dokumen ini dicetak dari aplikasi PADUKA pada ${fmtDT(DB.nowISO())}.</p>`; setTimeout(() => window.print(), 80); }
function printBukti() {
  const u = me(), app = application(u.id), ap = applicant(u.id) || {};
  printDoc(`<div class="pr-title">BUKTI PENDAFTARAN</div><table class="pr-table">
    <tr><td>Nomor Pendaftaran</td><td><b>${esc(app.nomor_pendaftaran)}</b></td></tr><tr><td>Nama Lengkap</td><td>${esc(ap.nama_lengkap)}</td></tr><tr><td>NISN</td><td>${esc(ap.nisn)}</td></tr>
    <tr><td>Tempat, Tanggal Lahir</td><td>${esc(ap.tempat_lahir)}, ${ap.tanggal_lahir ? fmtD(ap.tanggal_lahir) : ''}</td></tr><tr><td>Jalur</td><td>${esc(app.jalur)}</td></tr>
    <tr><td>Sekolah Tujuan</td><td>${esc(school(app.sekolah1_id)?.nama)}</td></tr>
    <tr><td>Status</td><td>${esc(app.status_verifikasi)} (${fmtDT(app.diverifikasi_pada)})</td></tr></table>
    <div class="pr-qr">${QR.svg('PADUKA|' + app.nomor_pendaftaran + '|' + (ap.nisn || ''), 170)}</div>`);
}
function printKwitansi() {
  const u = me(), p = payOf(u.id), ap = applicant(u.id) || {};
  printDoc(`<div class="pr-title">KWITANSI PEMBAYARAN</div><table class="pr-table">
    <tr><td>No. Transaksi</td><td><b>${esc(p.no_transaksi)}</b></td></tr><tr><td>Tanggal</td><td>${fmtDT(p.dibayar_pada)}</td></tr><tr><td>Nama Pendaftar</td><td>${esc(ap.nama_lengkap || u.nama)}</td></tr>
    <tr><td>Metode</td><td>${esc(METHODS.find(m => m.id === p.metode).nama)}</td></tr><tr><td>Biaya Pendaftaran</td><td>${rp(p.biaya)}</td></tr><tr><td>Biaya Layanan</td><td>${rp(p.layanan)}</td></tr>
    <tr class="pr-total"><td>Total</td><td>${rp(p.total)}</td></tr><tr><td>Status</td><td>LUNAS</td></tr></table><p class="pr-foot">Pembayaran ini adalah simulasi.</p>`);
}

/* ---------- Event ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const d = el.dataset;
  switch (d.act) {
    case 'back': return back();
    case 'go': return go(d.to);
    case 'tab': return go(d.tab);
    case 'auth': ui.authTab = d.tab || 'masuk'; return go('auth');
    case 'authtab': ui.authTab = d.tab; return render();
    case 'guest': DB.setSession({ guest: true }); ui.stack = []; return go('home', { replace: true });
    case 'logout': DB.setSession(null); ui.stack = []; ui.screen = 'welcome'; render(); return toast('Anda telah keluar');
    case 'jalur': ui.jalur = d.j; document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.j === d.j)); return;
    case 'upload': return $('#file-' + d.id).click();
    case 'pay-select': ui.method = d.m; return render();
    case 'pay-start': return payStart();
    case 'pay-confirm': return payConfirm();
    case 'pay-change': { const p = payOf(me().id); DB.update('payments', p.id, { status: 'Belum Dibayar', kode_bayar: null }); return render(); }
    case 'adminview': ui.adminId = +d.id; return go('adminview');
    case 'adminfilter': ui.adminFilter = d.f; return render();
    case 'admin-verify': { if (!isAdmin()) return; const x = application(+d.id); if (x && x.status_verifikasi === 'Dalam Proses') { verifyApplication(+d.id); toast('Pendaftar berhasil diverifikasi'); } return render(); }
    case 'faq': ui.faq = ui.faq === +d.id ? null : +d.id; return render();
    case 'print-bukti': return printBukti();
    case 'print-kwitansi': return printKwitansi();
  }
});
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); handlers[f.dataset.form](f); });
document.addEventListener('change', e => { if (e.target.matches('input[data-doc]')) handleFile(e.target); });
$('#btnReset').addEventListener('click', async () => { if (confirm('Hapus semua data demo di browser ini dan mulai dari awal?')) { DB.reset(); await ensureAdmin(); ui.stack = []; ui.screen = 'welcome'; render(); toast('Data demo direset'); } });

/* ---------- Mulai ---------- */
$('#burger').addEventListener('click', () => { const n = $('#tabbar'); n.classList.toggle('open'); $('#burger').setAttribute('aria-expanded', n.classList.contains('open')); });
setInterval(tick, 1000);
ensureAdmin().then(() => {
  ui.screen = isAdmin() ? 'admin' : sess() && (me() || sess().guest) ? 'home' : 'welcome';
  render();
});
window.PADUKA = { DB, go };
})();
