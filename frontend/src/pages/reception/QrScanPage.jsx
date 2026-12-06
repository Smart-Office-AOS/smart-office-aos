// Resepsiyon › QR tarama (issue #66) — docs/ui/ekran-icerik-listesi.md 3.3 (b)
// Giriş/Çıkış seçici, elle QR girişi, 7 durumlu sonuç paneli, reddedilende Manuel işlem.

import { useState } from 'react'
import PageHeader from '../../components/PageHeader'
import { useToast } from '../../components/ToastContext'
import ScanPanel from './ScanPanel'
import ManualActionModal from './ManualActionModal'
import { scanTypeLabel } from './scanOutcomes'
import './Reception.css'

export default function QrScanPage() {
  const toast = useToast()
  // Manuel işlem penceresi: { action } ya da null
  const [manual, setManual] = useState(null)

  return (
    <>
      <PageHeader
        title="QR tarama"
        description="Ziyaretçinin davet e-postasındaki QR kodunu okutun. Kimlik kontrolünü unutmayın."
        actions={
          <button type="button" className="btn btn-secondary" onClick={() => setManual({ action: 'CHECK_IN' })}>
            Manuel işlem
          </button>
        }
      />

      <section className="card card__body scan-page">
        <ScanPanel onManual={(action) => setManual({ action })} />
      </section>

      {manual && (
        <ManualActionModal
          initialAction={manual.action}
          onClose={() => setManual(null)}
          onDone={(visit, action) => {
            setManual(null)
            toast.success(`${visit.visitor.fullName}: ${scanTypeLabel(action).toLocaleLowerCase('tr-TR')} manuel olarak kaydedildi.`)
          }}
        />
      )}
    </>
  )
}
