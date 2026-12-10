/* eslint-disable @typescript-eslint/no-explicit-any */
'use client'

import { isOwner, isOzamiz } from '@/lib/constants'
import { Button } from '@/components/ui/button'
import { useAppSelector } from '@/lib/redux/hook'
import OwnerMark from '@/components/OwnerMark'
import { Check, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import PersonPicker from './PersonPicker'
import { useBarangayVoters, VoterOption } from './useBarangayVoters'

/** Status of an NR person's proof of registration (asenso.nr_proofs). */
export type NrProofStatus = 'pending' | 'approved' | 'rejected'

const badgeClass =
  'ml-1 inline-block rounded px-1 py-px text-[10px] font-semibold leading-tight text-white align-middle'

/** Small badge shown after a person's name. */
export function RegisteredBadge({
  registered,
  proof,
  onNrClick
}: {
  registered: boolean
  /** NR people only: status of their Voter's Certificate proof. */
  proof?: NrProofStatus | null
  /** Makes the NR badge a button (upload a proof). */
  onNrClick?: () => void
}) {
  if (registered) {
    return (
      <span className={`${badgeClass} bg-green-600`} title="Registered voter">
        R
      </span>
    )
  }
  if (proof === 'approved') {
    return (
      <span
        className={`${badgeClass} bg-teal-600`}
        title="Registered — from NR (Voter's Certificate approved)"
      >
        R*
      </span>
    )
  }
  const pending = proof === 'pending'
  const title = pending
    ? "Not registered — Voter's Certificate waiting for approval"
    : proof === 'rejected'
      ? "Not registered — Voter's Certificate was rejected"
      : 'Not registered'
  const color = pending ? 'bg-amber-500' : 'bg-gray-400'
  if (!onNrClick) {
    return (
      <span className={`${badgeClass} ${color}`} title={title}>
        NR{pending && '…'}
      </span>
    )
  }
  return (
    <button
      type="button"
      className={`${badgeClass} ${color} cursor-pointer underline decoration-dotted underline-offset-2 hover:brightness-110`}
      title={`${title}. Click to upload a Voter's Certificate.`}
      onClick={(e) => {
        // Do not also open the family editor.
        e.stopPropagation()
        onNrClick()
      }}
    >
      NR{pending && '…'}
    </button>
  )
}

/** AP member according to the AP crossmatch. Shown only when AP. */
export function ApBadge() {
  return (
    <span
      className="ml-1 inline-block rounded bg-blue-700 px-1 py-px text-[10px] font-semibold leading-tight text-white align-middle"
      title="AP member (AP crossmatch)"
    >
      AP
    </span>
  )
}

/** Asenso (the "A" checkbox in the family editor). */
export function AsensoBadge() {
  return (
    <span
      className="ml-1 inline-block rounded bg-orange-500 px-1 py-px text-[10px] font-semibold leading-tight text-white align-middle"
      title="Asenso"
    >
      A
    </span>
  )
}

/** Explains the badges shown after names on the household cards. */
export function BadgeLegend({
  showAp = true,
  apRestricted = true,
  showAsenso = true
}: {
  showAp?: boolean
  /** AP badges still limited to the owner and province admins. */
  apRestricted?: boolean
  showAsenso?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
      <span className="font-medium text-gray-700">Legend:</span>
      <span>
        <RegisteredBadge registered /> Registered voter
      </span>
      <span>
        <RegisteredBadge registered={false} /> Not registered
      </span>
      <span>
        <RegisteredBadge registered={false} proof="pending" /> Proof waiting
      </span>
      <span>
        <RegisteredBadge registered={false} proof="approved" /> Registered (from NR)
      </span>
      {showAp && (
        <span className="inline-flex items-center gap-1">
          <ApBadge /> AP member
          {apRestricted && (
            <OwnerMark tone="blue" />
          )}
        </span>
      )}
      {showAsenso && (
        <span>
          <AsensoBadge /> Asenso
        </span>
      )}
    </div>
  )
}

/** Name followed by its badges, as shown on the card. */
export function PersonLine({
  name,
  registered,
  ap,
  asenso,
  proof,
  onNrClick,
  className = ''
}: {
  name: string
  registered: boolean
  ap?: boolean | null
  asenso?: boolean | null
  proof?: NrProofStatus | null
  onNrClick?: () => void
  className?: string
}) {
  return (
    <div className={className}>
      {name}
      {/* Badges wrap to the next line together, never one by one. */}
      <span className="whitespace-nowrap">
        <RegisteredBadge
          registered={registered}
          proof={proof}
          onNrClick={onNrClick}
        />
        {ap === true && <ApBadge />}
        {asenso === true && <AsensoBadge />}
      </span>
    </div>
  )
}

type Slot = VoterOption | null

/**
 * Add / edit a family directly inside the household card.
 * `onSave` returns true when the family was saved, so the editor can close.
 */
export default function FamilyEditor({
  initialFamily,
  onSave,
  onCancel,
  onDirtyChange,
  hasRegisteredFromNr = false
}: {
  initialFamily: any | null
  /** Someone in it has an approved Voter's Certificate (counts as registered). */
  hasRegisteredFromNr?: boolean
  onSave: (family: any) => Promise<boolean>
  onCancel: () => void
  /** Told whether the form differs from what it opened with. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const location = useAppSelector((s) => s.location.selectedLocation)
  const user = useAppSelector((s) => s.user.user)
  const allowDuplicates = isOwner(user?.email)
  const showAsenso = !isOzamiz(location?.address)
  const voters = useBarangayVoters(true, location?.address, location?.name)

  const [husband, setHusband] = useState<Slot>(initialFamily?.husband ?? null)
  const [wife, setWife] = useState<Slot>(initialFamily?.wife ?? null)
  const [members, setMembers] = useState<VoterOption[]>(
    initialFamily?.family_members ?? []
  )
  // families.sp (old "Family of SP" tag): no longer edited here, but an
  // existing value is kept as is when the family is saved.
  const sp: string = initialFamily?.sp ?? ''
  const [allowNonRegistered, setAllowNonRegistered] = useState(false)
  const [saving, setSaving] = useState(false)

  // Unsaved changes? Compared with what the editor opened with.
  const [initialSnapshot] = useState(() =>
    JSON.stringify([
      initialFamily?.husband ?? null,
      initialFamily?.wife ?? null,
      initialFamily?.family_members ?? []
    ])
  )
  const dirty =
    JSON.stringify([husband, wife, members]) !== initialSnapshot
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  const anyRegistered =
    hasRegisteredFromNr ||
    !!husband?.voter_id ||
    !!wife?.voter_id ||
    members.some((m) => m.is_registered && !!m.voter_id)
  const nobodyEncoded = !husband && !wife && members.length === 0

  const addMember = (p: VoterOption) => {
    const name = p.fullname.trim().toLowerCase()
    if (
      !allowDuplicates &&
      members.some((m) => m.fullname.trim().toLowerCase() === name)
    ) {
      toast.error(`${p.fullname} is already a member of this family.`)
      return
    }
    setMembers((prev) => [
      ...prev,
      {
        voter_id: p.voter_id ?? null,
        fullname: p.fullname,
        relation: '',
        is_registered: p.is_registered !== false,
        asenso: true
      }
    ])
  }

  const save = async () => {
    if (nobodyEncoded) {
      toast.error('Add at least one person to the family.')
      return
    }
    setSaving(true)
    try {
      const ok = await onSave({
        id: initialFamily?.id,
        sp,
        husband,
        wife,
        family_members: members,
        allowNonRegistered
      })
      if (ok) onCancel()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="mb-2 rounded border-2 border-yellow-400 bg-yellow-50 p-2 text-sm shadow-sm"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) {
          const target = e.target as HTMLElement
          // Esc inside a search box only clears that box.
          if (target.tagName !== 'INPUT') onCancel()
        }
      }}
    >
      <div className="mb-2 text-xs font-semibold uppercase text-yellow-800">
        {initialFamily ? 'Edit family' : 'New family'}
      </div>

      <SpouseSlot
        label="Husband/Head #1"
        placeholder="Husband / Head #1: Lastname, Firstname"
        person={husband}
        showAsenso={showAsenso}
        voters={voters}
        autoFocus={!initialFamily}
        onChange={setHusband}
      />
      <SpouseSlot
        label="Wife/Head #2"
        placeholder="Wife / Head #2: Lastname, Firstname"
        person={wife}
        showAsenso={showAsenso}
        voters={voters}
        onChange={setWife}
      />

      <div className="mt-2">
        <div className="text-xs font-medium text-gray-600">
          Members ({members.length})
        </div>
        <ul className="mt-1 space-y-1">
          {members.map((m, idx) => (
            <li key={m.member_id ?? `new-${idx}-${m.fullname}`}>
              <PersonRow
                name={m.fullname}
                registered={!!m.is_registered}
                showAsenso={showAsenso}
                asenso={m.asenso === true}
                onAsensoChange={(checked) =>
                  setMembers((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, asenso: checked } : x))
                  )
                }
                removeLabel={`Remove ${m.fullname}`}
                onRemove={() =>
                  setMembers((prev) => prev.filter((_, i) => i !== idx))
                }
              />
            </li>
          ))}
        </ul>
        <div className="mt-1">
          <PersonPicker
            voters={voters}
            placeholder="+ Add member: Lastname, Firstname"
            onPick={addMember}
          />
        </div>
      </div>

      {!anyRegistered && !nobodyEncoded && (
        <label className="mt-2 flex items-center gap-2 text-xs text-red-700">
          <input
            type="checkbox"
            checked={allowNonRegistered}
            onChange={(e) => setAllowNonRegistered(e.target.checked)}
          />
          Nobody in this family is a registered voter. Save anyway.
        </label>
      )}

      <div className="mt-3 flex items-center gap-2">
        <div className="ml-auto flex gap-2">
          <Button size="xs" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button size="xs" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  )
}

function SpouseSlot({
  label,
  placeholder,
  person,
  voters,
  showAsenso,
  autoFocus,
  onChange
}: {
  label: string
  placeholder: string
  person: Slot
  voters: VoterOption[]
  showAsenso: boolean
  autoFocus?: boolean
  onChange: (p: Slot) => void
}) {
  return (
    <div className="mb-2">
      <div className="mb-0.5 text-xs font-medium text-gray-600">{label}</div>
      {person ? (
        <PersonRow
          name={person.fullname}
          registered={!!person.voter_id}
          showAsenso={showAsenso}
          asenso={person.is_asenso === true}
          onAsensoChange={(checked) => onChange({ ...person, is_asenso: checked })}
          removeLabel={`Remove ${label.toLowerCase()}`}
          onRemove={() => onChange(null)}
        />
      ) : (
        <PersonPicker
          voters={voters}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onPick={(p) => onChange({ ...p, is_asenso: true })}
        />
      )}
    </div>
  )
}

/**
 * One person in the editor: name on top; underneath, the registered badge
 * and the Asenso switch (a pill you click: orange "A Asenso ✓" when on,
 * grey "Not Asenso" when off). Trash on the right removes the person.
 */
function PersonRow({
  name,
  registered,
  showAsenso,
  asenso,
  onAsensoChange,
  removeLabel,
  onRemove
}: {
  name: string
  registered: boolean
  /** Show the Asenso switch (off in Ozamiz City; saved values are kept). */
  showAsenso: boolean
  asenso: boolean
  onAsensoChange: (checked: boolean) => void
  removeLabel: string
  onRemove: () => void
}) {
  return (
    <div className="flex items-start gap-2 rounded bg-white/70 px-2 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-tight">{name}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="-ml-1">
            <RegisteredBadge registered={registered} />
          </span>
          {showAsenso && (
            <button
              type="button"
              role="switch"
              aria-checked={asenso}
              title={asenso ? 'Asenso (click to unset)' : 'Not Asenso (click to set)'}
              onClick={() => onAsensoChange(!asenso)}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] font-semibold leading-tight transition-colors ${
                asenso
                  ? 'border-orange-500 bg-orange-500 text-white hover:bg-orange-600'
                  : 'border-gray-300 bg-white text-gray-500 hover:border-orange-400 hover:text-orange-600'
              }`}
            >
              {asenso ? (
                <>
                  A Asenso <Check className="h-3 w-3" />
                </>
              ) : (
                'Not Asenso'
              )}
            </button>
          )}
        </div>
      </div>
      <RemoveButton label={removeLabel} onClick={onRemove} />
    </div>
  )
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="text-red-500 hover:text-red-700"
      onClick={onClick}
    >
      <Trash2 className="h-4 w-4" />
    </button>
  )
}
