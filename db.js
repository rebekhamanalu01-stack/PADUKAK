/* PADUKA - lapisan database di browser.
   Struktur tabel sama persis dengan database/paduka_mysql.sql dan database/paduka.db,
   sehingga nanti mudah dipindah ke server (PHP/Node + MySQL). Data disimpan di localStorage. */
const DB = (() => {
  const KEY = 'paduka_db_v1', SESSION = 'paduka_session_v1';
  let data = null, memSession = null;

  const nowISO = () => new Date().toISOString();
  const ago = ms => new Date(Date.now() - ms).toISOString();

  function seed() {
    const d = {
      meta: { seq: {} },
      settings: [
        { key: 'nama_sekolah', value: 'SMA Negeri 2 Tarutung' },
        { key: 'tahun_ajaran', value: '2027/2028' },
        { key: 'biaya_pendaftaran', value: '150000' },
        { key: 'biaya_layanan', value: '2500' },
        { key: 'email_panitia', value: 'panitia@gmail.com' },
        { key: 'telepon_panitia', value: '(12345) 678-901' }
      ],
      users: [], applicants: [], applications: [], documents: [], payments: [], messages: [],
      doc_types: [
        { id: 1, kode: 'KK', nama: 'Kartu Keluarga', wajib: 1 },
        { id: 2, kode: 'AKTA', nama: 'Akta Kelahiran', wajib: 1 },
        { id: 3, kode: 'IJAZAH', nama: 'Ijazah/Surat Keterangan Lulus', wajib: 1 },
        { id: 4, kode: 'FOTO', nama: 'Pas Foto', wajib: 1 },
        { id: 5, kode: 'LAIN', nama: 'Dokumen Lainnya', wajib: 0 }
      ],
      schools: [
        { id: 1, nama: 'SMA Negeri 2 Tarutung', jenjang: 'SMA' }
      ],
      schedules: [
        { id: 1, urutan: 1, judul: 'Pendaftaran Akun & Data Diri', judul_singkat: 'Pendaftaran', tanggal_teks: '1 – 15 Juni 2027' },
        { id: 2, urutan: 2, judul: 'Verifikasi Berkas', judul_singkat: 'Verifikasi Berkas', tanggal_teks: '16 – 22 Juni 2027' },
        { id: 3, urutan: 3, judul: 'Pengumuman Hasil Seleksi', judul_singkat: 'Pengumuman Hasil Seleksi', tanggal_teks: '24 Juni 2027' },
        { id: 4, urutan: 4, judul: 'Daftar Ulang', judul_singkat: 'Daftar Ulang', tanggal_teks: '25 – 30 Juni 2027' },
        { id: 5, urutan: 5, judul: 'Awal Tahun Ajaran Baru', judul_singkat: 'Awal Tahun Ajaran Baru', tanggal_teks: '12 Juli 2027' }
      ],
      faqs: [
        { id: 1, urutan: 1, pertanyaan: 'Apa itu PADUKA?', jawaban: 'PADUKA adalah aplikasi Pendaftaran Peserta Didik Baru Online Terpadu khusus untuk SMA Negeri 2 Tarutung, agar proses pendaftaran lebih mudah, transparan, dan tepercaya.' },
        { id: 2, urutan: 2, pertanyaan: 'Dokumen apa saja yang harus diunggah?', jawaban: 'Kartu Keluarga, Akta Kelahiran, Ijazah/Surat Keterangan Lulus, dan Pas Foto. Dokumen Lainnya bersifat opsional. Format PDF, JPG, atau PNG dengan ukuran maksimal 2 MB per berkas.' },
        { id: 3, urutan: 3, pertanyaan: 'Bagaimana cara membayar uang pendaftaran?', jawaban: 'Buka menu Pembayaran, pilih metode (Virtual Account, QRIS, GoPay, atau DANA), lalu bayar sebelum batas waktu 24 jam. Setelah lunas, kwitansi dapat diunduh.' },
        { id: 4, urutan: 4, pertanyaan: 'Bagaimana cara mengetahui status verifikasi?', jawaban: 'Buka menu Status Verifikasi. Status berubah dari Dalam Proses menjadi Terverifikasi setelah seluruh berkas dan pembayaran dinyatakan valid.' },
        { id: 5, urutan: 5, pertanyaan: 'Di mana bukti pendaftaran?', jawaban: 'Setelah terverifikasi, buka menu Bukti Pendaftaran untuk melihat Nomor Pendaftaran dan kode QR, lalu tekan Unduh PDF untuk mencetaknya.' }
      ]
    };
    // akun demo (dipakai saat email & sandi dikosongkan)
    const uid = nextId(d, 'users');
    d.users.push({ id: uid, nama: 'Zun Fandi Lase', email: 'zun.fandi@email.com', password_hash: 'demo', role: 'peserta', is_demo: 1, created_at: nowISO() });
    d.applicants.push({ id: nextId(d, 'applicants'), user_id: uid, nisn: '0012345678', nama_lengkap: 'Zun Fandi Lase', tempat_lahir: 'Gunungsitoli', tanggal_lahir: '2011-12-04', jenis_kelamin: 'Laki-laki', alamat: 'Jl. Contoh No. 1', nama_ortu: 'Orang Tua Contoh', no_hp: '081200000000', updated_at: nowISO() });
    d.applications.push({ id: nextId(d, 'applications'), user_id: uid, jalur: 'Zonasi', sekolah1_id: 1, sekolah2_id: null, nomor_pendaftaran: null, status_verifikasi: 'Belum Diverifikasi', diverifikasi_pada: null, proses_mulai: null, updated_at: nowISO() });
    [[1, 'kk.pdf', 'Lengkap'], [2, 'akta.pdf', 'Lengkap'], [3, 'ijazah.pdf', 'Dalam Proses'], [4, 'foto.jpg', 'Lengkap']].forEach(([t, f, s]) =>
      d.documents.push({ id: nextId(d, 'documents'), user_id: uid, doc_type_id: t, nama_file: f, ukuran: 120000, mime: f.endsWith('jpg') ? 'image/jpeg' : 'application/pdf', status: s, diunggah_pada: s === 'Lengkap' ? ago(60000) : nowISO() }));
    d.messages.push(
      { id: nextId(d, 'messages'), user_id: uid, judul: 'Data diri tersimpan', isi: 'Data diri Anda berhasil disimpan.', tipe: 'data', dibaca: 0, dibuat_pada: ago(120000) },
      { id: nextId(d, 'messages'), user_id: uid, judul: 'Pilihan sekolah tersimpan', isi: 'Sekolah tujuan: SMA Negeri 2 Tarutung', tipe: 'sekolah', dibaca: 0, dibuat_pada: ago(110000) },
      { id: nextId(d, 'messages'), user_id: uid, judul: 'Selamat datang di PADUKA', isi: 'Lengkapi Data Diri, Pilihan Sekolah, dan Dokumen untuk melanjutkan pendaftaran.', tipe: 'info', dibaca: 1, dibuat_pada: ago(86400000) });
    return d;
  }

  function nextId(d, table) { d.meta.seq[table] = (d.meta.seq[table] || 0) + 1; return d.meta.seq[table]; }

  function load() {
    if (data) return data;
    try { const raw = localStorage.getItem(KEY); if (raw) data = JSON.parse(raw); } catch (e) { /* abaikan */ }
    if (!data) { data = seed(); save(); } else migrate();
    return data;
  }
  // Menyesuaikan data lama di browser agar sesuai versi khusus SMA Negeri 2 Tarutung
  function migrate() {
    let ch = false;
    if (!data.settings.find(s => s.key === 'nama_sekolah')) { data.settings.unshift({ key: 'nama_sekolah', value: 'SMA Negeri 2 Tarutung' }); ch = true; }
    if (data.schools.length !== 1 || data.schools[0].nama !== 'SMA Negeri 2 Tarutung') {
      data.schools = [{ id: 1, nama: 'SMA Negeri 2 Tarutung', jenjang: 'SMA' }];
      data.applications.forEach(a => { a.sekolah1_id = a.sekolah1_id ? 1 : null; a.sekolah2_id = null; });
      data.messages.forEach(m => { if (m.tipe === 'sekolah') m.isi = 'Sekolah tujuan: SMA Negeri 2 Tarutung'; });
      ch = true;
    }
    const f1 = data.faqs.find(f => f.id === 1);
    if (f1 && !/SMA Negeri 2 Tarutung/.test(f1.jawaban)) { f1.jawaban = 'PADUKA adalah aplikasi Pendaftaran Peserta Didik Baru Online Terpadu khusus untuk SMA Negeri 2 Tarutung, agar proses pendaftaran lebih mudah, transparan, dan tepercaya.'; ch = true; }
    [['email_panitia', 'bantuan@paduka.example', 'panitia@gmail.com'], ['telepon_panitia', '(00000) 000-000', '(12345) 678-901']].forEach(([k, old, nw]) => {
      const st = data.settings.find(s => s.key === k); if (st && st.value === old) { st.value = nw; ch = true; }
    });
    if (ch) save();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* mode privat: data hanya di memori */ } }

  const api = {
    all: t => load()[t],
    find: (t, fn) => load()[t].find(fn),
    where: (t, fn) => load()[t].filter(fn),
    insert(t, row) { const d = load(); row.id = nextId(d, t); d[t].push(row); save(); return row; },
    update(t, id, patch) { const r = load()[t].find(x => x.id === id); if (r) { Object.assign(r, patch); save(); } return r; },
    remove(t, id) { const d = load(); d[t] = d[t].filter(x => x.id !== id); save(); },
    setting: k => (load().settings.find(s => s.key === k) || {}).value,
    reset() { try { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); } catch (e) {} data = null; memSession = null; load(); },
    // sesi: { userId } atau { guest: true }
    getSession() { try { return JSON.parse(localStorage.getItem(SESSION)) || memSession; } catch (e) { return memSession; } },
    setSession(s) { memSession = s; try { s ? localStorage.setItem(SESSION, JSON.stringify(s)) : localStorage.removeItem(SESSION); } catch (e) {} },
    nowISO,
    async hash(text) {
      try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('paduka|' + text));
        return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''); }
      catch (e) { let h = 5381; for (const c of 'paduka|' + text) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return 'f' + h.toString(16); }
    }
  };
  load();
  return api;
})();
