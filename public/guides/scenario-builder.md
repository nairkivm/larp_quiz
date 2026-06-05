# Panduan Scenario Builder

Scenario Builder (SB) adalah alat yang digunakan untuk membangun skenario misteri sejarah Anda sendiri secara visual dan interaktif tanpa perlu memahami struktur JSON mentah.  

Scenario Builder terpisah dari mode "Single Player" (quiz). Anda bisa membuat banyak elemen kasus dan mengekspornya ke dalam satu file konfigurasi (`.json`) yang siap dipublikasikan atau dimainkan!

## Fitur Utama

1. **Memilih Basis Peta (World Map vs Custom Map)**
   Saat menggunakan Scenario Builder, Anda dapat memilih menggunakan **Peta Dunia** asli melalui sistem GIS, atau mengirim gambar kustom untuk membuat **Peta Fantasi/Cetak Biru** (Custom Map).  

2. **Daftar Komponen Inti**
   Skenario yang baik dibangun dengan komponen berikut:
   *   **Tokoh**: Masukkan daftar tokoh, saksi, korban, atau kelompok yang relevan dengan skenario Anda.
   *   **Lokasi**: Tandai titik koordinat spesifik (Pin) di peta, seperti "Istana Merdeka" atau "Kediaman Soekarno". Anda bisa mencarinya menggunakan kotak dialog *Search Engine* Nominatim di SB.
   *   **Area**: Jika Anda butuh zona blok, gunakan tools Area (Poligon) untuk menggambar batas-batas di atas peta. Sangat cocok jika Anda menjelaskan sebuah provinsi atau "Zona Konflik".
   *   **Clue**: Elemen investigatif tempat pemain menggabungkan fakta. Setiap Clue bisa merujuk (Mention) ke tokoh atau lokasi.

## Menyusun Deskripsi Clue (Penting!)
Rahasia membuat skenario di mesin ini adalah menghubungkan *(mentioning)* Tokoh dan Lokasi yang sudah Anda buat ke dalam teks narasi pada Clue.  
1. Saat membuat clue, panggil ID/Nama karakter secara presisi.
2. Saat menekan tombol `<Simpan>`, mesin SB akan mengonversi nama-nama orang yang terdaftar dengan sintaks `{{person:id}}` dan lokasi dengan `{{location:id}}` secara diam-diam.
3. Saat mode Quiz dimainkan, sintaks tersebutlah yang diubah menjadi isian rumpang (fill-in-the-blank text).

Contoh: 
*"Surat rahasia ditemukan di saku jas milik Jenderal Soedirman. Rutenya melewati wilayah Yogyakarta"*  
Kata **Jenderal Soedirman** dan **Yogyakarta** akan diubah menjadi pertanyaan teks rumpang jika Anda sebelumnya telah meregister keduanya dalam basis data SB Anda.

## Ekspor dan Impor Data
*   **Import Skenario (📥)**: Jika Anda ingin melanjutkan modifikasi dari file `.json` yang sudah ada, gunakan fungsi Impor (tombol dengan panah masuk).
*   **Export Skenario (📤)**: Ini mem-bundle seluruh data titik kordinat, list entitas, list relasi benang merah dan mengompressnya ke dalam sebuah berkas `.json`.
*   File `.json` hasil *Export* ini bisa dimainkan di mode "Single Player" dengan memilih skenario kustom.
