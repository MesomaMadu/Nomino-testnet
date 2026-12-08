import { ActiveCallView, CallsView, HomeView, WalletView } from '@/ui/app-screens'
import { BottomNav } from '@/ui/kit'

/** The real app screens with sample data, shown inside the phones on the landing page. */

const noop = () => undefined

export function HomeScreen() {
  return (
    <>
      <HomeView
        dateLabel="Wednesday, 11 Nov"
        greeting="Good morning"
        handle="@kingvilly"
        live={null}
        escrow="10.00"
        spent="0.84"
        spentNote="3 calls"
        recent={[
          { name: '@lara', sub: 'Last call today · 08:15', onCall: noop },
          { name: '@ada', sub: 'Last call yesterday · 19:30', onCall: noop },
        ]}
        onMenu={noop}
        menu={null}
      />
      <BottomNav tab="home" onTab={noop} onNewCall={noop} />
    </>
  )
}

export function CallScreen() {
  return (
    <ActiveCallView
      phase="in-call"
      phaseLabel="In call"
      peer="@lara"
      step={null}
      clock="02:14"
      showClock
      connection={{ label: 'Audio connected', tone: 'good' }}
      meters={[
        { label: 'Rate / min', value: '0.2520' },
        { label: 'Owed so far', value: '0.5628' },
        { label: 'Budget left', value: '9.4372' },
      ]}
      status={{ text: 'Payments are up to date.', alert: false }}
      notice={null}
      muted={false}
      onMute={noop}
      onHangup={noop}
      onAccept={noop}
      onDecline={noop}
      onMinimize={noop}
    />
  )
}

export function WalletScreen() {
  return (
    <>
      <WalletView
        addressShort="0x368b...60c4"
        copied={false}
        onCopy={noop}
        balance="24.60"
        network="Arc Testnet"
        escrow="10.00"
        inCall
        activity={[
          { id: 'a', title: 'Call with @lara', when: 'Today · 08:15', amount: '−0.27', tone: 'pay' },
          { id: 'b', title: 'Call from @ada', when: 'Yesterday · 19:42', amount: '+0.51', tone: 'earn' },
        ]}
        onAddFunds={noop}
        onReceive={noop}
        onExport={noop}
        wrongChain={false}
        switching={false}
        onSwitch={noop}
      />
      <BottomNav tab="wallet" onTab={noop} onNewCall={noop} />
    </>
  )
}

export function CallsScreen() {
  return (
    <>
      <CallsView
        rows={[
          {
            id: '1',
            name: '@lara',
            when: 'Today · 08:15',
            kind: 'outgoing',
            detail: 'Outgoing · 06:42',
            amount: '0.27 USDC',
            tone: 'pay',
            unsettled: false,
            canReclaim: false,
            explorerUrl: null,
          },
          {
            id: '2',
            name: '@ada',
            when: 'Yesterday · 19:30',
            kind: 'incoming',
            detail: 'Incoming · 12:05',
            amount: '+0.51 USDC',
            tone: 'earn',
            unsettled: false,
            canReclaim: false,
            explorerUrl: null,
          },
          {
            id: '3',
            name: '@tobi',
            when: '09 Nov · 14:10',
            kind: 'outgoing',
            detail: 'Outgoing · 03:18',
            amount: '0.10 USDC',
            tone: 'pay',
            unsettled: false,
            canReclaim: false,
            explorerUrl: null,
          },
        ]}
        filter="all"
        onFilter={noop}
        query=""
        onQuery={noop}
        onReclaim={noop}
        reclaimBusy={false}
      />
      <BottomNav tab="calls" onTab={noop} onNewCall={noop} />
    </>
  )
}
