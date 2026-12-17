# GajiRahasia — Paket Submit Zama Developer Program Season 6 (BNB Privacy Hackathon)

Status jujur per 16 Des 2026 11:45 WIB: kontrak + 13 tes lokal + demo UI selesai,
dan SUDAH DEPLOY BSC Testnet (Chapel, chainId 97) 16 Des 2026:
kontrak 0x4a4812b65f950ef7e427db00fe64497047dd6c25, tx 0xeb7c5bb55285cccd55a0446b3f6473a80b096b8c9cb42503f984dbc2530bfa04, blok 148749205,
biaya 0,0001835802 tBNB (testnet, bukan dana asli), employer() terverifikasi
read-back onchain. Jalur RPC yang tembus dari mesin build: https://bsc-testnet.drpc.org
(RPC resmi data-seed-prebsc timeout/403 dari sandbox). Record:
deployment-bsc-testnet.json, script: scripts/deploy-bsc-testnet.mjs.
BELUM daftar/submit HackQuest, BELUM ada reward/koin apa pun.
Deadline submit Zama track: 15 Jan 2027 23:59 UTC (= 16 Jan 2027 06:59 WIB),
terverifikasi di halaman HackQuest resmi 16 Des 2026. Sumber resmi:
https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain

## Judul & ringkasan (untuk form HackQuest)

**GajiRahasia — Confidential Payroll Ledger on BNB Chain**
Payroll onchain punya masalah: nominal gaji semua orang terbaca publik.
GajiRahasia mencatat gaji sebagai nilai terenkripsi `euint64` (Zama FHE):
pengamat onchain hanya melihat ciphertext handle, sedangkan hanya perusahaan
dan karyawan penerima yang punya akses ACL untuk mendekripsi nominalnya.

## Yang sudah terbukti (tes lokal, `npm test`)

1. Karyawan bisa mendekripsi gaji sendiri (5000).
2. Gaji terakumulasi terenkripsi (5000 + 2500 = 7500).
3. Non-employer ditolak membayar gaji.
4. Pihak luar (outsider) ditolak mendekripsi gaji karyawan.
5. Karyawan tidak bisa mendekripsi gaji rekan kerja (isolasi antar-karyawan).
6. Registrasi zero-address ditolak; registrasi ganda tidak menduplikasi roster.
7. Auditor yang diberi akses hanya bisa dekripsi karyawan itu (selective disclosure), bukan rekan lain; non-employer tidak bisa memberi akses auditor.
8. Auditor yang diberi akses sebelum pembayaran bisa dekripsi pembayaran berikutnya; setelah revoke, saldo dari pembayaran baru tidak bisa didekripsi auditor.
9. payBatch membayar banyak karyawan dalam satu transaksi, nominal tetap terisolasi per karyawan.
10. payBatch menolak batch kosong, panjang array tidak cocok, dan pemanggil non-employer.
    Total suite: 13 passing (3 FHECounter bawaan template + 10 GajiRahasia).

## Arsitektur singkat

- `contracts/GajiRahasia.sol` — ledger payroll terenkripsi, inherit `ZamaBscConfig`
  (BSC mainnet 56, BSC Testnet 97, lokal 31337), ACL hanya employer + karyawan penerima.
- `ignition/modules/GajiRahasia.ts` — modul deploy; network `bscTestnet` (chainId 97)
  sudah dikonfigurasi, private key via config variable (tidak di-commit).
- `demo/index.html` — demo UI statis (simulasi lokal, diberi label jelas;
  akan disambungkan ke kontrak testnet setelah deploy).
- Batasan MVP: ini ledger terenkripsi, belum settlement token cUSDT; tidak ada
  dana asli yang bergerak lewat kontrak ini.

## Skrip video demo 3 menit (rekam setelah deploy testnet)

- 0:00–0:20 Masalah: "Kalau payroll pindah onchain, gaji semua orang jadi publik."
- 0:20–0:50 Solusi: GajiRahasia, gaji terenkripsi euint64 di BNB Chain pakai Zama FHE.
- 0:50–1:40 Demo: employer bayar gaji terenkripsi di BSC Testnet → explorer hanya
  menunjukkan handle; karyawan login dan mendekripsi nominalnya sendiri.
- 1:40–2:20 Bukti privasi: akun outsider mencoba dekripsi → ditolak ACL; tes otomatis 13 passing.
- 2:20–3:00 Selective disclosure auditor (sudah terimplementasi + teruji) dan
  roadmap settlement cUSDT + slip gaji terenkripsi. Tutup dengan link repo + alamat kontrak testnet.

## Draft thread X (posting saat submit)

(Final 17 Des 2026, Inggris untuk juri, tiap post <=280 karakter terverifikasi
hitung: 125/211/254/180/173. Isi placeholder URL + verifikasi handle resmi Zama
saat posting; jangan posting dengan placeholder.)

1/ On-chain payroll leaks everyone's salary. We built GajiRahasia: an encrypted payroll ledger on BNB Chain using Zama FHE. 🧵
2/ Each salary is stored as an euint64. The public sees only a ciphertext handle; only the employer and the receiving employee can decrypt (ACL). Coworkers and outsiders are rejected — proven by automated tests.
3/ Live on BSC Testnet (chainId 97): contract 0x4a4812b65f950ef7e427db00fe64497047dd6c25. Encrypted paySalary tx 0xc833655e5fba739f3f28907ec852b49b437ddd5259953ace2f41699fe234374c — the employee decrypted exactly 5000; the amount never appeared on-chain.
4/ payBatch pays up to 50 employees in one transaction, each amount ACL-isolated. Selective disclosure lets an auditor see one employee only, with employer grant. 13 tests passing.
5/ Built for the Zama Developer Program Season 6 — BNB Privacy Hackathon. Honest MVP scope: encrypted ledger today, cUSDT settlement next. Code + demo: [URL repo] [URL demo]

## Checklist submit (urut)

- [x] tBNB masuk ke wallet testnet 0x38c78871EF7f068AaCfc0b3C33124A1cc4e47C41:
      saldo 0,2 tBNB BSC Testnet 97, nonce 0 (explorer read-only 16 Des 2026
      11:22 WIB; tx hash sumber belum dicatat).
- [x] Jalur RPC deploy dari mesin build: https://bsc-testnet.drpc.org tembus
      proxy sandbox (private key tidak pernah masuk browser/situs mana pun).
- [x] Deploy GajiRahasia ke BSC Testnet 97: kontrak 0x4a4812b65f950ef7e427db00fe64497047dd6c25,
      tx 0xeb7c5bb55285cccd55a0446b3f6473a80b096b8c9cb42503f984dbc2530bfa04, blok 148749205.
- [x] Uji paySalary terenkripsi + dekripsi di BSC Testnet SELESAI 17 Des 2026: tx 0xc833655e5fba739f3f28907ec852b49b437ddd5259953ace2f41699fe234374c, blok 148915616, gas 386083, biaya 0,0000386083 tBNB; handle publik 0x3397eb899920e96482597ad6747f260ae3b6b8dc0eff00000000000000610500; dekripsi sebagai karyawan demo = 5000 persis. Record pay-salary-bsc-testnet.json. Demo read-only sudah tersambung alamat kontrak; hosting publik demo masih gap.
- [ ] Publikasikan repo GitHub (tanpa private key/.env), README proyek.
- [x] Video pitch FINAL dibuat ulang 18 Des 2026: video/gaji-rahasia-pitch-live.mp4
      (101,3 dtk, 1280x720, VO Inggris + demo live + caption karaoke, standar Bos;
      terkirim grup Tim ARV SUPPLY message_id 474 menunggu cek Bos sebelum link
      submission HackQuest diganti; belum terupload ke repo GitLab).
      Video lama video/gaji-rahasia-pitch.mp4 (slide senyap) JANGAN DIPAKAI lagi.
- [ ] Posting thread X, simpan linknya.
- [ ] Daftar HackQuest dan submit ke Zama track sebelum 15 Jan 2027 23:59 UTC
      dengan 4 link wajib HackQuest: codebase, app website, X post, video pitch.
      Payout/KYC tidak tercantum di tab publik HackQuest (disclaimer: sponsor
      track menentukan jumlah akhir/distribusi/eligibility/pemenuhan hadiah) —
      konfirmasi lagi di form submit saat daftar.
- [ ] Alamat wallet penerima cUSDT: tanyakan ke Bos hanya bila menang/mau submit final.

## Verifikasi resmi 16 Des 2026 09:22 WIB (run self-awake)

- Sumber resmi: https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain (terbit 15 Des 2026, halaman di-crawl ulang 16 Des 2026).
- Link HackQuest resmi (tautan "Join the hackathon" di halaman Zama di atas): https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon — timeout saat dibuka run 09:22, lalu BERHASIL dibaca tanpa login 16 Des 2026 10:09–10:10 WIB (tab Overview, Prizes & Judging, Schedule; read-only, tidak daftar/submit/connect wallet).
- Terverifikasi dari HackQuest: deadline Zama track 15 Jan 2027 23:59 UTC (= 16 Jan 2027 06:59 WIB); tab Schedule menampilkan Submission 15 Des 2026 19:00 – 16 Jan 2027 06:59 (tanpa label zona waktu, cocok dengan konversi UTC di atas) dan Reward 23 Jan 2027 06:59. Total hadiah semua track 65.000 USD, Zama track 10.000 USD (rincian pembagian pemenang tidak ditampilkan di teks yang terlihat — rincian cUSDT tetap dari halaman resmi Zama).
- Syarat submit umum HackQuest: 4 link wajib — project codebase, app website, X post introducing the product, video pitch (durasi video tidak tercantum di bagian yang diperiksa; syarat Zama tetap video demo 3 menit + thread/artikel X, jadi pakai standar Zama yang lebih ketat). Syarat umum alamat kontrak terdeploy tidak terlihat di tab publik, tapi syarat Zama tetap deploy BSC testnet.
- Payout/KYC: TIDAK tercantum di tab publik yang diperiksa (tidak ada metode pembayaran, wallet penerima, pajak, usia/negara/ukuran tim). Disclaimer: jumlah akhir, distribusi, eligibility, dan pemenuhan hadiah ditentukan sponsor track; HackQuest tidak bertanggung jawab atas pencairan kecuali dinyatakan lain. Risiko ini dicatat apa adanya — konfirmasi di form submit/sponsor sebelum submit final.
- Syarat submit resmi Zama: app berfungsi di Zama Protocol + deploy BNB Smart Chain testnet; codebase smart contract + frontend; demo berjalan di website; dokumentasi rapi; video demo 3 menit; thread/artikel di X.
- Reward resmi: total 10.000 cUSDT maks 5 pemenang (3.500 / 2.500 / 2.000 / 1.000 / 1.000), distribusi bisa disesuaikan kualitas. Bonus pool 10.000 cUSDT hanya peserta season sebelumnya — tidak eligible, tidak dihitung.

### Peta kriteria juri resmi -> bukti kita / gap

- Use case (confidentiality essential): payroll — gaji publik = produk gagal. Bukti: ringkasan + skrip video di atas. Gap: none untuk narasi.
- Confidentiality design (apa terenkripsi, siapa dekripsi): euint64 + ACL employer+karyawan. Bukti: kontrak + tes outsider ditolak + diagram alur enkripsi/dekripsi (mermaid) dan tabel "who can see what" di README (ditambah 16 Des 2026 10:52 WIB). Gap: none untuk dokumentasi desain.
- Functionality (end-to-end BSC testnet): TERBUKTI di testnet — kontrak ter-deploy di BSC Testnet 97 (0x4a4812b65f950ef7e427db00fe64497047dd6c25, employer() terverifikasi read-back) dan registerEmployee karyawan demo 0x657052e7c5Db29483dc4F007f60b9069f17fCa47 sukses onchain 16 Des 2026 (tx 0x81223e0659a17be22c0c2f5e43c1c58219b62e51a1c9fe15b19886f4708e56eb, blok 148749726, isEmployee=true, employeeCount=1, record onchain-test-bsc-testnet.json); paySalary terenkripsi + dekripsi karyawan SELESAI 17 Des 2026 (tx 0xc833655e5fba739f3f28907ec852b49b437ddd5259953ace2f41699fe234374c, blok 148915616, dekripsi = 5000, record pay-salary-bsc-testnet.json). Gap functionality berikutnya: hosting publik demo + alur dekripsi di browser.
- UX (encrypted state terasa sederhana): demo statis + panel read-only tersambung kontrak testnet ter-deploy (alamat terisi default). Gap: hosting publik demo + alur dekripsi karyawan di browser.
- Mainnet readiness (kode bersih, teruji, terdokumentasi): tes lokal 13 passing, dokumentasi paket ini. Gap: README repo publik + repo GitHub belum dipublikasikan.
