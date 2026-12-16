type Action<Args extends unknown[] = []> = (...args: Args) => void | Promise<void>

export interface Account {
  nominoId: string
  handle?: string | null
  displayName?: string | null
  email?: string | null
  avatarUrl?: string | null
  address?: string | null
  ratePerSecond?: string | null
  rateConfirmed?: boolean
}

export interface Contact {
  nominoId: string
  handle?: string | null
  displayName?: string | null
  avatarUrl?: string | null
  online?: boolean
}

export interface UserLookup {
  exists: boolean
  isSelf?: boolean
  nominoId?: string
  handle?: string | null
  displayName?: string | null
  avatarUrl?: string | null
  ratePerSecond?: string
  isDefault?: boolean
  isContact?: boolean
  online?: boolean
}

export interface Recent {
  id: string
  peer: string
  peerDisplayName?: string | null
  peerAvatarUrl?: string | null
  direction: 'incoming' | 'outgoing'
  reason: string
  at: string
  seconds?: number
  amount?: string
  settled?: boolean
  txUrl?: string | null
}

export interface WebCall {
  id: string
  phase: 'calling' | 'ringing' | 'connecting' | 'active' | 'ended'
  direction: 'incoming' | 'outgoing'
  peer: string
  peerDisplayName?: string | null
  peerAvatarUrl?: string | null
  ratePerSecond?: string
  rateIsDefault?: boolean
  seconds?: number
  amount?: string
  balanceLeft?: string
  refund?: string
  txUrl?: string | null
  muted?: boolean
  reason?: string
  createdAt?: number
}

export interface ProfileUpdate {
  handle: string
  displayName: string
  ratePerSecond: string
}

export interface Quote {
  ratePerSecond: string
  isDefault?: boolean
  free?: boolean
}

export interface WorkspaceProps {
  authStatus?: 'unconfigured' | 'loading' | 'signed-out' | 'signed-in'
  account?: Account | null
  balance?: string | null
  initialTarget?: string
  creatorRate?: string | null
  rateIsDefault?: boolean
  recents?: Recent[]
  contacts?: Contact[]
  call?: WebCall | null
  notice?: string | null
  onSignIn?: Action
  onSignOut?: Action
  onPrepareCall?: (target: string) => Promise<Quote>
  onCall?: Action<[string]>
  onDelivered?: Action<[string]>
  onAccept?: Action
  onDecline?: Action
  onEnd?: Action
  onDismiss?: Action
  onMute?: Action
  onSetupWallet?: Action
  onAddFunds?: Action
  onEnableNotifications?: Action
  onSaveProfile?: Action<[ProfileUpdate]>
  onAddContact?: Action<[string]>
  onRemoveContact?: Action<[string]>
  onReport?: Action<[string, string]>
  onBlock?: Action<[string]>
}
