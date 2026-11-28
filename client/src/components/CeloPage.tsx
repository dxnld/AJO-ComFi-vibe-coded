import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bot,
  Check,
  Coins,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiCall, naira, shortDate } from '../api';
import {
  CeloAgentStatus,
  CeloStatus,
  CeloTransferItem,
  ReviewData,
  TabName,
  TextileQuoteResult,
  TextileRateInfo,
  WalletBalance,
} from '../types';

function getExplorerBase(celoStatus: CeloStatus | null): string {
  return (
    celoStatus?.explorerUrl ||
    (celoStatus?.chainId === 42220
      ? 'https://celoscan.io'
      : 'https://sepolia.celoscan.io')
  );
}

const CeloNetworkBanner: React.FC<{
  celoStatus: CeloStatus;
}> = ({ celoStatus }) => {
  const [copiedToken, setCopiedToken] = useState(false);
  const explorerBase = getExplorerBase(celoStatus);

  const copyContract = async () => {
    await navigator.clipboard.writeText(celoStatus.cngnAddress);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  return (
    <div className="wallet-hero rounded-3xl p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
          <Coins className="w-4 h-4" />
          {celoStatus.network}
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-black/25 border border-white/15 text-[11px] font-semibold num">
          Chain {celoStatus.chainId}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="text-xs text-emerald-100/75">Conversion rate</div>
          <div className="num text-2xl font-extrabold mt-0.5">
            1 cNGN = ₦1.00
          </div>
        </div>
        <span className="text-[11px] text-emerald-100/80 inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
          10-block finality
        </span>
      </div>

      <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-[11px]">
        <div className="min-w-0">
          <div className="text-emerald-100/70">cNGN contract</div>
          <div className="num truncate text-white/95 font-medium">
            {celoStatus.cngnAddress}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={copyContract}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="Copy contract address"
          >
            {copiedToken ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <a
            href={`${explorerBase}/token/${celoStatus.cngnAddress}`}
            target="_blank"
            rel="noreferrer"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="View cNGN contract on Celoscan"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};

export const CeloDepositPanel: React.FC<{
  celoStatus: CeloStatus;
}> = ({ celoStatus }) => {
  const [depositAddr, setDepositAddr] = useState<string | null>(null);
  const [addrError, setAddrError] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<CeloTransferItem[]>([]);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [fxRate, setFxRate] = useState<TextileRateInfo | null>(null);
  const [usdtInput, setUsdtInput] = useState('10');
  const [quote, setQuote] = useState<TextileQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);

  const explorerBase = getExplorerBase(celoStatus);

  useEffect(() => {
    if (!celoStatus.enabled) return;

    apiCall<TextileRateInfo>('/celo/fx/rate')
      .then(setFxRate)
      .catch(() => {});

    apiCall<TextileQuoteResult>('/celo/fx/quote', {
      method: 'POST',
      body: JSON.stringify({ direction: 'USDT_TO_CNGN', amount: 10 }),
    })
      .then(setQuote)
      .catch(() => {});

    apiCall<CeloTransferItem[]>('/celo/transfers')
      .then((list) =>
        setDeposits(
          Array.isArray(list)
            ? list.filter((t) => t.direction === 'DEPOSIT')
            : [],
        ),
      )
      .catch(() => {});

    if (!celoStatus.depositConfigured) {
      setDepositAddr(null);
      setAddrError(null);
      return;
    }

    apiCall<{ address: string }>('/celo/deposit-address')
      .then((res) => {
        setDepositAddr(res.address);
        setAddrError(null);
      })
      .catch((e) => setAddrError(e.message));
  }, [celoStatus.enabled, celoStatus.depositConfigured]);

  const handleCopy = async () => {
    if (!depositAddr) return;
    await navigator.clipboard.writeText(depositAddr);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handlePreviewQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(usdtInput);
    if (!(num >= 1)) {
      setQuoteErr('Enter at least 1 USD₮ for a Textile FX quote.');
      return;
    }
    setQuoting(true);
    setQuoteErr(null);
    try {
      const res = await apiCall<TextileQuoteResult>('/celo/fx/quote', {
        method: 'POST',
        body: JSON.stringify({ direction: 'USDT_TO_CNGN', amount: num }),
      });
      setQuote(res);
    } catch (err: any) {
      setQuoteErr(err?.message || 'Unable to fetch quote');
    } finally {
      setQuoting(false);
    }
  };

  return (
    <div className="space-y-4">
      <CeloNetworkBanner celoStatus={celoStatus} />

      <section className="surface-card rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-emerald-400" />
            <h2 className="font-display text-base font-bold">
              Textile FX corridor (USD₮ → cNGN)
            </h2>
          </div>
          {fxRate && (
            <span className="text-[11px] font-semibold text-emerald-400 num">
              1 USD₮ ≈ ₦{fxRate.ngnPerUsdt.toLocaleString('en-NG')}
            </span>
          )}
        </div>

        <p className="text-xs text-[var(--c-muted)] leading-relaxed">
          Have USD₮ on Celo? Preview a live Textile FX swap into cNGN, then
          send the received cNGN directly to your AJO deposit address below.
        </p>

        <form onSubmit={handlePreviewQuote} className="flex gap-2">
          <input
            type="number"
            min={1}
            step="0.5"
            value={usdtInput}
            onChange={(e) => setUsdtInput(e.target.value)}
            placeholder="USD₮ amount"
            className="flex-1 min-h-[42px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
          <button
            type="submit"
            disabled={quoting}
            className="btn-lilac min-h-[42px] rounded-xl px-4 text-xs font-semibold shrink-0 disabled:opacity-50"
          >
            {quoting ? 'Quoting...' : 'Quote cNGN'}
          </button>
        </form>

        {quoteErr && (
          <p className="text-xs text-amber-400">{quoteErr}</p>
        )}

        {quote && (
          <div className="rounded-xl surface-muted p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--c-muted)]">You receive</span>
              <span className="num text-sm font-bold text-emerald-400">
                {naira(quote.buyAmount)} ({quote.buyAmount.toLocaleString('en-NG')} cNGN)
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--c-muted)]">
              <span>Rate · Protocol fee</span>
              <span className="num">
                ₦{quote.ngnPerUsdt.toLocaleString('en-NG')}/USD₮ · {quote.feeAmount} {quote.sellSymbol}
              </span>
            </div>
            {fxRate?.availableUsdtLiquidity && (
              <div className="flex items-center justify-between text-[11px] text-[var(--c-muted)]">
                <span>Textile FX Celo liquidity</span>
                <span className="num">
                  ${fxRate.availableUsdtLiquidity.toLocaleString('en-US')} USD₮
                </span>
              </div>
            )}
            <a
              href={quote.swapUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 w-full min-h-[38px] rounded-lg surface-card px-3 text-xs font-semibold flex items-center justify-center gap-1.5 text-[var(--c-lilac)] hover:bg-[var(--c-surface-2)]"
            >
              Swap USD₮ → cNGN on Textile FX
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </section>

      <section className="surface-card rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-base font-bold">
          Your cNGN deposit address
        </h2>
        <p className="text-xs text-[var(--c-muted)] leading-relaxed">
          Send cNGN on {celoStatus.network} to this address. Confirmed
          transfers credit your Naira balance automatically at 1:1.
        </p>

        {!celoStatus.depositConfigured ? (
          <div className="rounded-xl surface-muted p-3.5 text-xs text-[var(--c-muted)] leading-relaxed">
            Deposit address derivation awaits server configuration (
            <span className="num text-[var(--c-text)]">
              CELO_MASTER_MNEMONIC
            </span>
            ). Once set, your dedicated 0x address appears here.
          </div>
        ) : depositAddr ? (
          <div className="flex items-center justify-between gap-3 rounded-xl surface-muted p-3.5">
            <span className="num text-xs sm:text-sm break-all">
              {depositAddr}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg surface-card shrink-0 hover:bg-[var(--c-surface-2)]"
              aria-label="Copy deposit address"
            >
              {copiedAddr ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-amber-500">
            {addrError || 'Generating your deposit address...'}
          </p>
        )}
      </section>

      {deposits.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-sm font-bold">
            Recent cNGN deposits
          </h3>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {deposits.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                    <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">cNGN deposit</div>
                    <div className="text-xs text-[var(--c-muted)] num">
                      {shortDate(t.createdAt)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="num text-sm font-bold">
                    +{naira(t.amountNgn)}
                  </div>
                  <a
                    href={`${explorerBase}/tx/${t.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                  >
                    Celoscan
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export const CeloWithdrawPanel: React.FC<{
  celoStatus: CeloStatus;
  wallet?: WalletBalance;
  backTab?: TabName;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  celoStatus,
  wallet,
  backTab = 'withdraw',
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  const [toAddress, setToAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [withdrawals, setWithdrawals] = useState<CeloTransferItem[]>([]);
  const [fxRate, setFxRate] = useState<TextileRateInfo | null>(null);

  const explorerBase = getExplorerBase(celoStatus);
  const minW = celoStatus.minWithdraw ?? 500;
  const maxW = celoStatus.maxWithdraw ?? 50000;

  useEffect(() => {
    if (!celoStatus.enabled) return;
    apiCall<TextileRateInfo>('/celo/fx/rate')
      .then(setFxRate)
      .catch(() => {});
    apiCall<CeloTransferItem[]>('/celo/transfers')
      .then((list) =>
        setWithdrawals(
          Array.isArray(list)
            ? list.filter((t) => t.direction === 'WITHDRAWAL')
            : [],
        ),
      )
      .catch(() => {});
  }, [celoStatus.enabled]);

  const numericAmount = Number(amount || 0);
  const usdtApprox =
    fxRate?.ngnPerUsdt && numericAmount > 0
      ? (numericAmount / fxRate.ngnPerUsdt).toFixed(2)
      : null;

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!celoStatus.withdrawConfigured) {
      return onNotify(
        'Treasury signer is not configured on the server yet',
        true,
      );
    }
    const cleanAddr = toAddress.trim();
    const num = Number(amount);
    if (!/^0x[a-fA-F0-9]{40}$/.test(cleanAddr)) {
      return onNotify('Enter a valid 0x Celo address', true);
    }
    if (!(num >= minW && num <= maxW)) {
      return onNotify(
        `Amount must be between ${naira(minW)} and ${naira(maxW)}`,
        true,
      );
    }

    const shortAddr = `${cleanAddr.slice(0, 6)}...${cleanAddr.slice(-4)}`;
    onReviewThenPin({
      screenTitle: 'Review cNGN withdrawal',
      summaryVerb: 'Sending cNGN',
      summaryTarget: `to ${shortAddr}`,
      title: `Withdraw ${naira(num)} as cNGN`,
      subtitle: `${celoStatus.network} · ${shortAddr}`,
      amount: num,
      rows: [
        {
          label: 'Network',
          value: `${celoStatus.network} (${celoStatus.chainId})`,
        },
        { label: 'Destination', value: shortAddr },
        { label: 'Token', value: 'cNGN (1:1 Naira)' },
        ...(usdtApprox
          ? [{ label: 'Textile FX value', value: `≈ ${usdtApprox} USD₮` }]
          : []),
        { label: 'Fee', value: '₦0' },
      ],
      back: backTab,
      pinLabel: `to send ${naira(num)} cNGN`,
      exec: async (pin) => {
        const res = await apiCall('/celo/withdraw', {
          method: 'POST',
          body: JSON.stringify({
            toAddress: cleanAddr,
            amount: num,
            pin,
          }),
        });
        await onRefresh();
        apiCall<CeloTransferItem[]>('/celo/transfers')
          .then((list) =>
            setWithdrawals(
              Array.isArray(list)
                ? list.filter((t) => t.direction === 'WITHDRAWAL')
                : [],
            ),
          )
          .catch(() => {});
        setToAddress('');
        setAmount('');
        return {
          title: 'cNGN withdrawal sent',
          amount: num,
          reference: res.reference,
          status: res.status,
          fee: '₦0',
          details: [
            { label: 'Network', value: celoStatus.network },
            { label: 'Destination', value: res.toAddress },
            { label: 'Tx hash', value: res.txHash || 'Submitted' },
          ],
          back: 'wallet',
        };
      },
    });
  };

  return (
    <div className="space-y-4">
      <CeloNetworkBanner celoStatus={celoStatus} />

      <form
        onSubmit={handleWithdraw}
        className="surface-card rounded-2xl p-5 space-y-4"
      >
        <h2 className="font-display text-base font-bold">
          Send cNGN to a Celo wallet
        </h2>

        {!celoStatus.withdrawConfigured && (
          <div className="rounded-xl surface-muted p-3 text-xs text-[var(--c-muted)] leading-relaxed">
            Live on-chain withdrawals require{' '}
            <span className="num text-[var(--c-text)]">
              CELO_TREASURY_PRIVATE_KEY
            </span>{' '}
            (funded with cNGN + CELO for gas) on the server.
          </div>
        )}

        <div>
          <label className="block text-xs text-[var(--c-muted)] mb-1.5">
            Destination Celo address (0x...)
          </label>
          <input
            type="text"
            required
            value={toAddress}
            onChange={(e) => setToAddress(e.target.value)}
            placeholder="0x..."
            className="w-full min-h-[46px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--c-muted)] mb-1.5">
            Amount ({naira(minW)} – {naira(maxW)})
          </label>
          <input
            type="number"
            min={minW}
            max={maxW}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="5000"
            className="w-full min-h-[46px] rounded-xl surface-muted px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
          <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[var(--c-muted)] num">
            <span>{wallet ? `Available: ${naira(wallet.available)}` : ''}</span>
            {usdtApprox && (
              <span className="text-emerald-400">
                ≈ {usdtApprox} USD₮ via Textile FX
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {[1000, 5000, 10000].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(String(v))}
                className="min-h-[32px] rounded-full surface-muted px-3 text-xs font-semibold num hover:bg-[var(--c-surface-2)]"
              >
                {naira(v)}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={!celoStatus.withdrawConfigured}
          className="btn-primary w-full min-h-[46px] rounded-xl px-5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          Review cNGN withdrawal
        </button>
      </form>

      {withdrawals.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-sm font-bold">
            Recent cNGN withdrawals
          </h3>
          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {withdrawals.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4 text-[var(--c-lilac)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">cNGN withdrawal</div>
                    <div className="text-xs text-[var(--c-muted)] num truncate">
                      {shortDate(t.createdAt)} · {t.toAddress.slice(0, 6)}...
                      {t.toAddress.slice(-4)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="num text-sm font-bold">
                    -{naira(t.amountNgn)}
                  </div>
                  <a
                    href={`${explorerBase}/tx/${t.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                  >
                    Celoscan
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export const CeloAgentPanel: React.FC<{
  celoStatus: CeloStatus | null;
  onNotify?: (msg: string, bad?: boolean) => void;
}> = ({ celoStatus, onNotify }) => {
  const [agent, setAgent] = useState<CeloAgentStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);

  const loadAgent = () => {
    apiCall<CeloAgentStatus>('/celo/agent/status')
      .then(setAgent)
      .catch(() => {});
  };

  useEffect(() => {
    if (celoStatus?.enabled === false) return;
    loadAgent();
  }, [celoStatus?.enabled]);

  if (!agent) return null;

  const explorerBase = getExplorerBase(celoStatus);
  const shortReg = `${agent.erc8004.identityRegistry.slice(0, 6)}...${agent.erc8004.identityRegistry.slice(-4)}`;
  const shortReactor = `${agent.textileFx.contracts.limitOrderReactor.slice(0, 6)}...${agent.textileFx.contracts.limitOrderReactor.slice(-4)}`;

  const handleEvaluate = async () => {
    setChecking(true);
    setCheckMsg(null);
    try {
      await apiCall('/celo/agent/evaluate', { method: 'POST' });
      loadAgent();
      setCheckMsg('Corridor & circle health check logged');
      onNotify?.('Corridor & circle check completed');
    } catch (err: any) {
      const msg = err?.message || 'Unable to run agent check';
      setCheckMsg(msg);
      onNotify?.(msg, true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[var(--c-lilac)]" />
          <h2 className="font-display text-base font-bold">
            AJO Settlement &amp; FX Agent
          </h2>
        </div>
        <span className="text-[11px] text-[var(--c-muted)] num">
          {agent.network} · {agent.chainId}
        </span>
      </div>

      <div className="surface-card rounded-2xl p-4 space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl surface-muted p-3 space-y-1">
            <div className="text-[11px] text-[var(--c-muted)]">
              ERC-8004 Identity
            </div>
            <div className="font-semibold flex items-center justify-between gap-2">
              <span className="num">
                {agent.erc8004.agentId
                  ? `Agent #${agent.erc8004.agentId}`
                  : shortReg}
              </span>
              {agent.erc8004.verifiedOnChain ? (
                <span className="text-emerald-400 text-[11px]">Verified</span>
              ) : (
                <span className="text-amber-400 text-[11px]">
                  {agent.erc8004.agentId ? 'Pending RPC' : 'Ready to mint'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-3 pt-0.5 text-[11px]">
              <a
                href="/.well-known/agent-registration.json"
                target="_blank"
                rel="noreferrer"
                className="text-[var(--c-lilac)] hover:underline inline-flex items-center gap-1"
              >
                Registration JSON
                <ExternalLink className="w-3 h-3" />
              </a>
              {agent.erc8004.scanUrl && (
                <a
                  href={agent.erc8004.scanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  8004scan
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <div className="rounded-xl surface-muted p-3 space-y-1">
            <div className="text-[11px] text-[var(--c-muted)]">
              Textile FX &amp; Attribution
            </div>
            <div className="font-semibold flex items-center justify-between gap-2">
              <span className="num">
                1 USD₮ = ₦{agent.textileFx.rate.ngnPerUsdt.toLocaleString('en-NG')}
              </span>
              <span
                className={`text-[11px] ${
                  agent.attribution.configured
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {agent.attribution.configured ? 'ERC-8021 Active' : 'Tag unset'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--c-muted)] num truncate">
              Reactor {shortReactor} · {agent.attribution.sdk}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleEvaluate}
          disabled={checking}
          className="w-full min-h-[40px] rounded-xl surface-muted hover:bg-[var(--c-surface-2)] px-4 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Checking corridor & circles...' : 'Run Corridor & Circle Check'}
        </button>
        {checkMsg && (
          <p className="text-[11px] text-emerald-400 text-center">{checkMsg}</p>
        )}

        {agent.recentRuns.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-[var(--c-border)]">
            <div className="text-[11px] font-semibold text-[var(--c-muted)] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Agent activity
            </div>
            <div className="space-y-2">
              {agent.recentRuns.slice(0, 3).map((r) => (
                <div key={r.id} className="rounded-xl surface-muted p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.title}</span>
                    <span className="text-[11px] text-[var(--c-muted)] num">
                      {shortDate(r.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--c-muted)] leading-relaxed">
                    {r.summary}
                  </p>
                  {r.txHash && (
                    <a
                      href={`${explorerBase}/tx/${r.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--c-lilac)] hover:underline"
                    >
                      View on Celoscan
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

interface Props {
  celoStatus: CeloStatus | null;
  mode?: 'deposit' | 'withdraw';
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}

export const CeloPage: React.FC<Props> = ({
  celoStatus,
  mode = 'deposit',
  onBack,
  onRefresh,
  onReviewThenPin,
  onNotify,
}) => {
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-lg font-bold">
            {mode === 'withdraw' ? 'Withdraw cNGN' : 'Add cNGN'}
          </h1>
          <p className="text-xs text-[var(--c-muted)]">
            {celoStatus?.network || 'Celo Mainnet'} · Chain{' '}
            <span className="num">{celoStatus?.chainId || 42220}</span>
          </p>
        </div>
      </div>

      {!celoStatus?.enabled ? (
        <div className="surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)] space-y-2">
          <div className="font-semibold text-[var(--c-text)]">
            Celo rail disabled
          </div>
          <p className="text-xs">
            Set <span className="num">CELO_ENABLED=true</span> on the server to
            enable Celo Mainnet cNGN deposits and withdrawals.
          </p>
        </div>
      ) : mode === 'withdraw' ? (
        <CeloWithdrawPanel
          celoStatus={celoStatus}
          backTab="celo"
          onRefresh={onRefresh}
          onReviewThenPin={onReviewThenPin}
          onNotify={onNotify}
        />
      ) : (
        <CeloDepositPanel celoStatus={celoStatus} />
      )}
    </div>
  );
};
