/** Indonesian copy for API error codes. Pages use this map and do not translate codes themselves. */
export const API_ERRORS: Record<string, string> = {
  invalid_login: 'Email atau kata sandi salah.',
  too_many_attempts: 'Terlalu banyak percobaan. Coba lagi nanti.',
  other_device: 'Akun Anda masuk di perangkat lain.',
  signed_out: 'Sesi berakhir. Masuk lagi.',
  origin: 'Permintaan ditolak.',
  not_found: 'Data tidak ditemukan.',
  forbidden: 'Anda tidak dapat melakukan ini.',
  invalid_request: 'Permintaan tidak lengkap.',
  invalid_change: 'Perubahan peran tidak dikenali.',
  invalid_role: 'Peran tidak dikenali.',
  invalid_company: 'Nama perusahaan atau batas kursi tidak valid.',
  invalid_successor: 'Penerus tidak valid.',
  invalid_decision: 'Keputusan tidak dikenali.',
  already_pending: 'Sudah ada permintaan yang menunggu untuk email ini.',
  not_pending: 'Permintaan ini sudah diputuskan.',
  reason_required: 'Alasan wajib diisi.',
  email_in_use: 'Email ini sudah dipakai.',
  seats_full: 'Kursi penuh.',
  sign_in_required: 'Masuk dengan email undangan ini sebelum menerimanya.',
  password_required: 'Isi kata sandi.',
  password_length: 'Kata sandi minimal 12 karakter.',
  step_up_required: 'Masukkan kata sandi lagi untuk melanjutkan.',
  send_failed: 'Tautan belum terkirim. Coba lagi.',
  unavailable: 'Layanan sedang tidak tersedia.',
  offline: 'Tidak dapat menghubungi server.',
};

export function apiErrorText(code: string | undefined): string {
  if (!code) return 'Permintaan gagal. Coba lagi.';
  return API_ERRORS[code] ?? 'Permintaan gagal. Coba lagi.';
}
