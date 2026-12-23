import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ConfirmAction, TextField } from './ui'
import { Disclosure } from './Disclosure'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { useAmIOwner, useHousehold, useMyHousehold } from '../state/household'
import { useOnline } from '../lib/online'
import { buildExport, downloadJson, exportFileName } from '../lib/exportData'

const errorKey = (e: unknown) => `errors.${e instanceof ServiceError ? e.code : 'unknown'}`

/** A phone keyboard writes ’ for ', capitals or a double space: still the same name. */
const loose = (s: string) => s.normalize('NFC').replace(/[‘’ʼ′´`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()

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
    <Card className="flex flex-col pb-0 text-sm">
      <p className="pb-2 font-semibold">{t('privacy.noAds')}</p>
      {(['saved', 'ai', 'phone', 'prices', 'barcode', 'feedback'] as const).map((part) => (
        <Disclosure key={part} title={t(`privacy.${part}Title`)} className="border-t border-border">
          <p className="text-muted">{t(`privacy.${part}`, { reply: t('help.replyLabel') })}</p>
        </Disclosure>
      ))}
      <Disclosure title={t('privacy.errorsTitle')} className="border-t border-border">
        <p className="text-muted">{t('privacy.errors')}</p>
      </Disclosure>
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
  const matches = loose(typed) === loose(household.name)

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
                // The server compares more strictly: it gets the name as saved.
                await households.deleteAll(household.id, household.name)
                await reload() // Opens another household, or the setup screen when none is left.
              } catch (e) {
                setError(t(errorKey(e)))
                await reload() // The answer may have been lost after deleting.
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
