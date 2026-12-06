"""Membangun paduka_mysql.sql dan paduka.db (SQLite) dari satu definisi skema."""
import sqlite3, os, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))

TABLES = """
CREATE TABLE users (
  id {PK},
  nama VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(128) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'peserta',
  is_demo TINYINT NOT NULL DEFAULT 0,
  created_at {DT} NOT NULL
);
CREATE TABLE schools (
  id {PK},
  nama VARCHAR(120) NOT NULL,
  jenjang VARCHAR(10) NOT NULL
);
CREATE TABLE doc_types (
  id {PK},
  kode VARCHAR(10) NOT NULL UNIQUE,
  nama VARCHAR(80) NOT NULL,
  wajib TINYINT NOT NULL DEFAULT 1
);
CREATE TABLE applicants (
  id {PK},
  user_id INTEGER NOT NULL UNIQUE,
  nisn CHAR(10) NOT NULL,
  nama_lengkap VARCHAR(100) NOT NULL,
  tempat_lahir VARCHAR(60) NOT NULL,
  tanggal_lahir DATE NOT NULL,
  jenis_kelamin VARCHAR(10) NOT NULL,
  alamat VARCHAR(255) NOT NULL,
  nama_ortu VARCHAR(100) NOT NULL,
  no_hp VARCHAR(20) NOT NULL,
  updated_at {DT} NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE applications (
  id {PK},
  user_id INTEGER NOT NULL UNIQUE,
  jalur VARCHAR(20) NOT NULL DEFAULT 'Zonasi',
  sekolah1_id INTEGER NULL,
  sekolah2_id INTEGER NULL,
  nomor_pendaftaran VARCHAR(30) NULL UNIQUE,
  status_verifikasi VARCHAR(25) NOT NULL DEFAULT 'Belum Diverifikasi',
  proses_mulai {DT} NULL,
  diverifikasi_pada {DT} NULL,
  updated_at {DT} NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (sekolah1_id) REFERENCES schools(id),
  FOREIGN KEY (sekolah2_id) REFERENCES schools(id),
  CHECK (jalur IN ('Zonasi','Afirmasi','Prestasi','Perpindahan')),
  CHECK (status_verifikasi IN ('Belum Diverifikasi','Dalam Proses','Terverifikasi')),
  CHECK (sekolah1_id IS NULL OR sekolah2_id IS NULL OR sekolah1_id <> sekolah2_id)
);
CREATE TABLE documents (
  id {PK},
  user_id INTEGER NOT NULL,
  doc_type_id INTEGER NOT NULL,
  nama_file VARCHAR(255) NOT NULL,
  ukuran INTEGER NOT NULL,
  mime VARCHAR(60) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Dalam Proses',
  diunggah_pada {DT} NOT NULL,
  UNIQUE (user_id, doc_type_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (doc_type_id) REFERENCES doc_types(id),
  CHECK (ukuran <= 2097152),
  CHECK (status IN ('Dalam Proses','Lengkap'))
);
CREATE TABLE payments (
  id {PK},
  user_id INTEGER NOT NULL UNIQUE,
  biaya INTEGER NOT NULL,
  layanan INTEGER NOT NULL,
  total INTEGER NOT NULL,
  metode VARCHAR(20) NOT NULL,
  kode_bayar VARCHAR(40) NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'Belum Dibayar',
  no_transaksi VARCHAR(20) NULL UNIQUE,
  kedaluwarsa_pada {DT} NULL,
  dibayar_pada {DT} NULL,
  dibuat_pada {DT} NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CHECK (metode IN ('va_bca','va_bni','va_mandiri','qris','gopay','dana')),
  CHECK (status IN ('Belum Dibayar','Menunggu Pembayaran','Lunas','Kedaluwarsa'))
);
CREATE TABLE schedules (
  id {PK},
  urutan INTEGER NOT NULL,
  judul VARCHAR(100) NOT NULL,
  judul_singkat VARCHAR(60) NOT NULL,
  tanggal_teks VARCHAR(40) NOT NULL
);
CREATE TABLE messages (
  id {PK},
  user_id INTEGER NOT NULL,
  judul VARCHAR(100) NOT NULL,
  isi VARCHAR(255) NOT NULL,
  tipe VARCHAR(20) NOT NULL DEFAULT 'info',
  dibaca TINYINT NOT NULL DEFAULT 0,
  dibuat_pada {DT} NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE faqs (
  id {PK},
  urutan INTEGER NOT NULL,
  pertanyaan VARCHAR(150) NOT NULL,
  jawaban TEXT NOT NULL
);
CREATE TABLE settings (
  `key` VARCHAR(40) NOT NULL PRIMARY KEY,
  value VARCHAR(200) NOT NULL
);
CREATE INDEX idx_documents_user ON documents(user_id);
CREATE INDEX idx_messages_user ON messages(user_id, dibaca);
"""

SEED = """
INSERT INTO settings (`key`, value) VALUES
 ('nama_sekolah','SMA Negeri 2 Tarutung'),('tahun_ajaran','2027/2028'),('biaya_pendaftaran','150000'),('biaya_layanan','2500'),
 ('email_panitia','panitia@gmail.com'),('telepon_panitia','(12345) 678-901');
INSERT INTO doc_types (id,kode,nama,wajib) VALUES
 (1,'KK','Kartu Keluarga',1),(2,'AKTA','Akta Kelahiran',1),(3,'IJAZAH','Ijazah/Surat Keterangan Lulus',1),
 (4,'FOTO','Pas Foto',1),(5,'LAIN','Dokumen Lainnya',0);
INSERT INTO schools (id,nama,jenjang) VALUES
 (1,'SMA Negeri 2 Tarutung','SMA');
INSERT INTO schedules (id,urutan,judul,judul_singkat,tanggal_teks) VALUES
 (1,1,'Pendaftaran Akun & Data Diri','Pendaftaran','1 – 15 Juni 2027'),
 (2,2,'Verifikasi Berkas','Verifikasi Berkas','16 – 22 Juni 2027'),
 (3,3,'Pengumuman Hasil Seleksi','Pengumuman Hasil Seleksi','24 Juni 2027'),
 (4,4,'Daftar Ulang','Daftar Ulang','25 – 30 Juni 2027'),
 (5,5,'Awal Tahun Ajaran Baru','Awal Tahun Ajaran Baru','12 Juli 2027');
INSERT INTO faqs (id,urutan,pertanyaan,jawaban) VALUES
 (1,1,'Apa itu PADUKA?','PADUKA adalah aplikasi Pendaftaran Peserta Didik Baru Online Terpadu khusus untuk SMA Negeri 2 Tarutung, agar proses pendaftaran lebih mudah, transparan, dan tepercaya.'),
 (2,2,'Dokumen apa saja yang harus diunggah?','Kartu Keluarga, Akta Kelahiran, Ijazah/Surat Keterangan Lulus, dan Pas Foto. Dokumen Lainnya bersifat opsional. Format PDF, JPG, atau PNG dengan ukuran maksimal 2 MB per berkas.'),
 (3,3,'Bagaimana cara membayar uang pendaftaran?','Buka menu Pembayaran, pilih metode (Virtual Account, QRIS, GoPay, atau DANA), lalu bayar sebelum batas waktu 24 jam. Setelah lunas, kwitansi dapat diunduh.'),
 (4,4,'Bagaimana cara mengetahui status verifikasi?','Buka menu Status Verifikasi. Status berubah dari Dalam Proses menjadi Terverifikasi setelah seluruh berkas dan pembayaran dinyatakan valid.'),
 (5,5,'Di mana bukti pendaftaran?','Setelah terverifikasi, buka menu Bukti Pendaftaran untuk melihat Nomor Pendaftaran dan kode QR, lalu tekan Unduh PDF untuk mencetaknya.');
-- Akun demo (kata sandi: demo123) beserta data contoh
INSERT INTO users (id,nama,email,password_hash,role,is_demo,created_at) VALUES
 (1,'Zun Fandi Lase','zun.fandi@email.com','{DEMO_HASH}','peserta',1,'2026-11-20 08:00:00'),
 (2,'Administrator Panitia','admin@paduka.example','{ADMIN_HASH}','admin',0,'2026-11-20 08:00:00');
INSERT INTO applicants (id,user_id,nisn,nama_lengkap,tempat_lahir,tanggal_lahir,jenis_kelamin,alamat,nama_ortu,no_hp,updated_at) VALUES
 (1,1,'0012345678','Zun Fandi Lase','Gunungsitoli','2011-12-04','Laki-laki','Jl. Contoh No. 1','Orang Tua Contoh','081200000000','2026-11-20 08:05:00');
INSERT INTO applications (id,user_id,jalur,sekolah1_id,status_verifikasi,updated_at) VALUES
 (1,1,'Zonasi',1,'Belum Diverifikasi','2026-11-20 08:06:00');
INSERT INTO documents (id,user_id,doc_type_id,nama_file,ukuran,mime,status,diunggah_pada) VALUES
 (1,1,1,'kk.pdf',120000,'application/pdf','Lengkap','2026-11-20 08:10:00'),
 (2,1,2,'akta.pdf',120000,'application/pdf','Lengkap','2026-11-20 08:11:00'),
 (3,1,3,'ijazah.pdf',120000,'application/pdf','Dalam Proses','2026-11-20 08:12:00'),
 (4,1,4,'foto.jpg',120000,'image/jpeg','Lengkap','2026-11-20 08:13:00');
INSERT INTO messages (user_id,judul,isi,tipe,dibaca,dibuat_pada) VALUES
 (1,'Data diri tersimpan','Data diri Anda berhasil disimpan.','data',0,'2026-11-20 08:05:00'),
 (1,'Pilihan sekolah tersimpan','Sekolah tujuan: SMA Negeri 2 Tarutung','sekolah',0,'2026-11-20 08:06:00'),
 (1,'Selamat datang di PADUKA','Lengkapi Data Diri, Pilihan Sekolah, dan Dokumen untuk melanjutkan pendaftaran.','info',1,'2026-11-20 08:00:00');
"""

VIEWS = """
-- Tampilan rekap untuk panitia
CREATE VIEW v_rekap_pendaftar AS
SELECT u.id AS user_id, a.nisn, a.nama_lengkap, ap.jalur,
       s1.nama AS sekolah_tujuan,
       (SELECT COUNT(*) FROM documents d WHERE d.user_id = u.id AND d.status = 'Lengkap') AS dokumen_lengkap,
       COALESCE(p.status,'Belum Dibayar') AS status_pembayaran,
       ap.status_verifikasi, ap.nomor_pendaftaran
FROM users u
JOIN applicants a ON a.user_id = u.id
LEFT JOIN applications ap ON ap.user_id = u.id
LEFT JOIN schools s1 ON s1.id = ap.sekolah1_id
LEFT JOIN payments p ON p.user_id = u.id
WHERE u.role = 'peserta';
"""

def h(t): return hashlib.sha256(('paduka|' + t).encode()).hexdigest()
def render(txt, pk, dt):
    return (txt.replace('{PK}', pk).replace('{DT}', dt).replace('{DEMO_HASH}', h('demo123')).replace('{ADMIN_HASH}', h('admin123')))

# ---- MySQL
my = ("-- PADUKA - Pendaftaran Peserta Didik Baru Online Terpadu\n-- Database MySQL / MariaDB (import lewat phpMyAdmin atau: mysql -u root -p < paduka_mysql.sql)\n"
      "CREATE DATABASE IF NOT EXISTS paduka CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\nUSE paduka;\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n"
      + render(TABLES, 'INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY', 'DATETIME').replace('CHECK (sekolah1_id IS NULL OR sekolah2_id IS NULL OR sekolah1_id <> sekolah2_id)', 'CHECK (sekolah1_id IS NULL OR sekolah2_id IS NULL OR sekolah1_id <> sekolah2_id)')
      + "\nSET FOREIGN_KEY_CHECKS=1;\n" + render(SEED, '', '') + render(VIEWS, '', ''))
open(os.path.join(HERE, 'paduka_mysql.sql'), 'w', encoding='utf-8').write(my)

# ---- SQLite
lite_tables = render(TABLES, 'INTEGER PRIMARY KEY AUTOINCREMENT', 'TEXT').replace('`key`', 'key')
lite_seed = render(SEED, '', '').replace('`key`', 'key')
path = os.path.join(HERE, 'paduka.db')
if os.path.exists(path): os.remove(path)
con = sqlite3.connect(path)
con.execute('PRAGMA foreign_keys=ON')
con.executescript(lite_tables + lite_seed + render(VIEWS, '', ''))
con.commit()
open(os.path.join(HERE, 'paduka_sqlite.sql'), 'w', encoding='utf-8').write('PRAGMA foreign_keys=ON;\n' + lite_tables + lite_seed + render(VIEWS, '', ''))
print({t: con.execute(f'select count(*) from {t}').fetchone()[0] for t in ['users','applicants','applications','documents','schools','schedules','faqs','messages','settings']})
print(con.execute('select * from v_rekap_pendaftar').fetchall())
