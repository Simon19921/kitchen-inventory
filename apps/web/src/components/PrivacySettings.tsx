import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ConfirmAction, TextField } from './ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { useAmIOwner, useHousehold, useMyHousehold } from '../state/household'
import { useOnline } from '../lib/online'
import { buildExport, downloadJson, exportFileName } from '../lib/exportData'

const errorKey = (e: unknown) => `errors.${e instanceof ServiceError ? e.code : 'unknown'}`

/** More → Privacy and your data (Spec section 11 and Plan §9): the notice, Export data, delete. */
export function PrivacyCards() {
  return (
    <>
      <PrivacyNotice />
      <ExportCard />
      <DeleteHouseholdCard />
    </>
  )
}

function PrivacyNotice() {
  const { t } = useTranslation()
  return (
    <Card className="flex flex-col gap-2 text-sm">
      {(['saved', 'ai', 'phone', 'prices', 'barcode', 'feedback'] as const).map((part) => (
        <div key={part}>
          <h2 className="font-semibold">{t(`privacy.${part}Title`)}</h2>
          <p className="text-muted">{t(`privacy.${part}`, { reply: t('help.replyLabel') })}</p>
        </div>
      ))}
      <p className="text-muted">{t('privacy.never')}</p>
    </Card>
  )
}

function ExportCard() {
  const { t } = useTranslation()
  const services = useServices()
  const mine = useMyHousehold()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const file = exportFileName()
      const how = downloadJson(await buildExport(services, mine), file)
      setMessage(t(how === 'chooser' ? 'privacy.exportedChoose' : 'privacy.exported', { file }))
    } catch (e) {
      setError(t(errorKey(e)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('privacy.exportTitle')}</h2>
      <p className="text-sm text-muted">{t('privacy.exportIntro')}</p>
      <Button variant="secondary" busy={busy} disabled={!online} onClick={() => void run()}>
        {t('privacy.export')}
      </Button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}

function DeleteHouseholdCard() {
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const { reload } = useHousehold()
  const owner = useAmIOwner()
  const online = useOnline()
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const matches = typed.trim().toLowerCase() === household.name.trim().toLowerCase()

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold text-warn">{t('privacy.deleteTitle')}</h2>
      <p className="text-sm text-muted">{t('privacy.deleteIntro')}</p>
      {owner ? (
        <>
          <TextField
            id="delete-household-name"
            label={t('privacy.deleteLabel', { name: household.name })}
            value={typed}
            autoComplete="off"
            maxLength={80}
            onChange={(e) => setTyped(e.target.value)}
          />
          <ConfirmAction
            label={t('privacy.delete')}
            question={t('privacy.deleteQuestion', { name: household.name })}
            confirmLabel={t('privacy.deleteConfirm')}
            cancelLabel={t('common.cancel')}
            disabled={!online || !matches}
            onConfirm={async () => {
              setError(null)
              try {
                await households.deleteAll(household.id, typed)
                await reload() // Opens another household, or the setup screen when none is left.
              } catch (e) {
                setError(t(errorKey(e)))
              }
            }}
          />
        </>
      ) : (
        <p className="text-sm">{t('privacy.ownerOnly')}</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}
