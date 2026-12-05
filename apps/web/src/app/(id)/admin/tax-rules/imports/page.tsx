'use client';

import Link from 'next/link';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { fakeAdminSave } from '@/components/admin-shell';
import { Button } from '@/components/ui/button';
import { Facts, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { date, dateTime } from '@/lib/format';
import { djpImport as d, importHistory } from '@/lib/tax-rules';
import { taxRulesNav } from '../nav';

export default function DjpImportPage() {
  return (
    <>
      <PageHeader
        title="Impor referensi DJP"
        description="Berkas resmi DJP untuk Kode Transaksi, Kode Objek Pajak, Kode Cap Fasilitas dan Satuan Ukur diunggah apa adanya, dibaca sebagai data, lalu diterbitkan sebagai versi bertanggal di pustaka. Kode yang ditarik tetap ada di rilis lama."
      />
      <SubNav items={taxRulesNav} />
      <div className="space-y-6">
        <Panel
          title={`Impor terakhir: ${d.table}, terjadwal mulai ${date(d.from)}`}
          description="Contoh demo. Ditinjau Nadia Putri dan diterbitkan 29 Des 2026. Berkas asli dan checksum disimpan; makro tidak pernah dijalankan."
          action={<Button className="h-9" onClick={() => fakeAdminSave('Di aplikasi sungguhan, berkas DJP dipilih di sini lalu dibandingkan dengan rilis sebelumnya.')}><Upload aria-hidden /> Unggah berkas DJP</Button>}
        >
          <Facts
            className="mb-5"
            items={[
              { label: 'Berkas', value: <span className="flex items-center gap-1.5"><FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />{d.file}</span> },
              { label: 'Diambil dari DJP', value: <span className="num">{dateTime(d.retrieved)}</span> },
              { label: 'SHA-256', value: <span className="num">{d.sha256}</span> },
              { label: 'Rilis sebelumnya', value: d.previous },
              { label: 'Mulai berlaku', value: <span className="num">{date(d.from)}</span> },
              { label: 'Pemeriksaan', value: 'Tata letak dikenal, tidak ada duplikat, nol di depan dipertahankan' },
            ]}
          />
          <div className="relative overflow-x-auto rounded-md border">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pl-4 font-medium">Perubahan</th>
                  <th scope="col" className="px-3 py-2 font-medium">Kode</th>
                  <th scope="col" className="px-3 py-2 font-medium">Label</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {d.added.map((a) => (
                  <tr key={a.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill tone="accent">Ditambah</Pill></td>
                    <td className="num px-3">{a.code}</td>
                    <td className="px-3">{a.label}</td>
                    <td className="pr-4 text-muted-foreground">Tersedia untuk faktur yang diunggah mulai {date(d.from)}</td>
                  </tr>
                ))}
                {d.changed.map((c) => (
                  <tr key={c.code} className="border-b">
                    <td className="py-2.5 pl-4"><Pill>Diubah</Pill></td>
                    <td className="num px-3">{c.code}</td>
                    <td className="px-3"><del className="text-muted-foreground">{c.from}</del> <span aria-label="menjadi">→</span> {c.to}</td>
                    <td className="pr-4 text-muted-foreground">Label lama tetap di dokumen terbit</td>
                  </tr>
                ))}
                {d.withdrawn.map((w) => (
                  <tr key={w.code}>
                    <td className="py-2.5 pl-4"><Pill tone="warning">Ditarik</Pill></td>
                    <td className="num px-3">{w.code}</td>
                    <td className="px-3">{w.label}</td>
                    <td className="pr-4 text-muted-foreground">Dipakai {w.usedBy} draf di beberapa perusahaan; tetap ada di rilis lama</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice tone="info" className="mt-4">
            Jumlah baris: 34 → 35. Satu ekspor contoh lolos validasi. Perusahaan dengan draf yang memakai {d.withdrawn[0].code} sudah menerima pemberitahuan Aturan pajak berubah di aplikasi. Lihat <Link href="/admin/tax-rules/djp-unit-codes" className="font-medium underline underline-offset-2">Satuan Ukur DJP</Link> di pustaka.
          </Notice>
        </Panel>

        <Panel title="Riwayat impor" flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">Diunggah</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Tabel</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Berkas</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Selisih</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.map((h) => (
                  <tr key={h.at + h.table} className="border-b last:border-b-0">
                    <td className="num py-2.5 pl-5">{dateTime(h.at)}</td>
                    <td className="px-3">{h.table}</td>
                    <td className="px-3 text-muted-foreground">{h.file}</td>
                    <td className="px-3">{h.result}</td>
                    <td className="pr-5">{h.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
