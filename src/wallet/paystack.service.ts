import { BadRequestException, Injectable } from '@nestjs/common';
import { toKobo, verifyPaystackSignature } from './paystack.utils';

export interface PaystackBankItem {
  name: string;
  code: string;
}

const FALLBACK_NG_BANKS: PaystackBankItem[] = [
  { name: 'Access Bank', code: '044' },
  { name: 'Citibank Nigeria', code: '023' },
  { name: 'Ecobank Nigeria', code: '050' },
  { name: 'Fidelity Bank', code: '070' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'First City Monument Bank', code: '214' },
  { name: 'Globus Bank', code: '00103' },
  { name: 'Guaranty Trust Bank', code: '058' },
  { name: 'Keystone Bank', code: '082' },
  { name: 'Kuda Bank', code: '50211' },
  { name: 'Moniepoint MFB', code: '50515' },
  { name: 'OPay Digital Services Limited', code: '999992' },
  { name: 'PalmPay', code: '999991' },
  { name: 'Polaris Bank', code: '076' },
  { name: 'Providus Bank', code: '101' },
  { name: 'Stanbic IBTC Bank', code: '221' },
  { name: 'Standard Chartered Bank', code: '068' },
  { name: 'Sterling Bank', code: '232' },
  { name: 'Union Bank of Nigeria', code: '032' },
  { name: 'United Bank For Africa', code: '033' },
  { name: 'Unity Bank', code: '215' },
  { name: 'VFD Microfinance Bank', code: '566' },
  { name: 'Wema Bank', code: '035' },
  { name: 'Zenith Bank', code: '057' },
];

@Injectable()
export class PaystackService {
  private bankCache: { at: number; items: PaystackBankItem[] } | null = null;

  private secretKey(): string {
    return (process.env.PAYSTACK_SECRET_KEY || '').trim();
  }

  isConfigured(): boolean {
    return Boolean(this.secretKey());
  }

  mode(): 'TEST' | 'LIVE' | 'UNCONFIGURED' {
    const key = this.secretKey();
    if (!key) return 'UNCONFIGURED';
    return key.startsWith('sk_test_') ? 'TEST' : 'LIVE';
  }

  status() {
    return {
      configured: this.isConfigured(),
      mode: this.mode(),
    };
  }

  verifyWebhook(rawBody: string | Buffer, signature?: string): boolean {
    return verifyPaystackSignature(rawBody, signature, this.secretKey());
  }

  private async request<T = any>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const key = this.secretKey();
    if (!key) {
      throw new BadRequestException(
        'Paystack is not configured on the server (PAYSTACK_SECRET_KEY missing).',
      );
    }

    const res = await fetch(`https://api.paystack.co${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...((init.headers as Record<string, string>) || {}),
      },
    });

    const json = (await res.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: T;
    } | null;

    if (!res.ok || !json?.status) {
      throw new BadRequestException(
        json?.message || `Paystack request failed (${res.status})`,
      );
    }

    return json.data as T;
  }

  async listNigerianBanks(): Promise<PaystackBankItem[]> {
    const withTestBank = (items: PaystackBankItem[]) => {
      if (this.mode() !== 'TEST') return items;
      if (items.some((b) => b.code === '001')) return items;
      return [{ name: 'Paystack Test Bank (001)', code: '001' }, ...items];
    };

    if (
      this.bankCache &&
      Date.now() - this.bankCache.at < 60 * 60 * 1000 &&
      this.bankCache.items.length > 0
    ) {
      return withTestBank(this.bankCache.items);
    }

    if (!this.isConfigured()) {
      return FALLBACK_NG_BANKS;
    }

    try {
      const data = await this.request<Array<{ name: string; code: string; active?: boolean }>>(
        '/bank?country=nigeria&perPage=100',
      );
      const seen = new Set<string>();
      const items = (data || [])
        .filter((b) => b?.name && b?.code && b.active !== false)
        .filter((b) => {
          if (seen.has(b.code)) return false;
          seen.add(b.code);
          return true;
        })
        .map((b) => ({ name: b.name, code: String(b.code) }))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (items.length > 0) {
        this.bankCache = { at: Date.now(), items };
        return withTestBank(items);
      }
    } catch {
      // Fall back to static Nigerian bank directory if Paystack bank endpoint is temporarily unreachable
    }

    return withTestBank(FALLBACK_NG_BANKS);
  }

  async resolveAccount(accountNumber: string, bankCode: string) {
    const cleanNum = (accountNumber || '').trim();
    const cleanCode = (bankCode || '').trim();
    if (!/^\d{10}$/.test(cleanNum)) {
      throw new BadRequestException('Account number must be 10 digits');
    }
    if (!cleanCode) {
      throw new BadRequestException('Select your bank first');
    }

    const data = await this.request<{
      account_number: string;
      account_name: string;
      bank_id?: number;
    }>(
      `/bank/resolve?account_number=${encodeURIComponent(cleanNum)}&bank_code=${encodeURIComponent(cleanCode)}`,
    );

    return {
      accountNumber: data.account_number || cleanNum,
      accountName: data.account_name,
      bankCode: cleanCode,
    };
  }

  async initializeTransaction(params: {
    email: string;
    amountNgn: number;
    reference: string;
    callbackUrl: string;
    channels?: string[];
    metadata?: Record<string, any>;
  }) {
    const amountKobo = toKobo(params.amountNgn);
    const data = await this.request<{
      authorization_url: string;
      access_code: string;
      reference: string;
    }>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: params.email,
        amount: amountKobo,
        currency: 'NGN',
        reference: params.reference,
        callback_url: params.callbackUrl,
        ...(params.channels?.length ? { channels: params.channels } : {}),
        metadata: params.metadata || {},
      }),
    });

    return {
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
      reference: data.reference || params.reference,
      amountKobo,
    };
  }

  async verifyTransaction(reference: string) {
    const cleanRef = (reference || '').trim();
    if (!cleanRef) {
      throw new BadRequestException('Payment reference is required');
    }

    const data = await this.request<{
      id: number;
      status: string;
      reference: string;
      amount: number;
      currency: string;
      channel?: string;
      paid_at?: string;
      gateway_response?: string;
      metadata?: Record<string, any>;
    }>(`/transaction/verify/${encodeURIComponent(cleanRef)}`);

    return data;
  }

  async createTransferRecipient(params: {
    name: string;
    accountNumber: string;
    bankCode: string;
  }): Promise<string> {
    const data = await this.request<{ recipient_code: string }>(
      '/transferrecipient',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'nuban',
          name: params.name,
          account_number: params.accountNumber,
          bank_code: params.bankCode,
          currency: 'NGN',
        }),
      },
    );
    return data.recipient_code;
  }

  async initiateTransfer(params: {
    amountNgn: number;
    recipientCode: string;
    reference: string;
    reason?: string;
  }) {
    const amountKobo = toKobo(params.amountNgn);
    const data = await this.request<{
      transfer_code: string;
      reference: string;
      status: string;
      amount: number;
    }>('/transfer', {
      method: 'POST',
      body: JSON.stringify({
        source: 'balance',
        amount: amountKobo,
        recipient: params.recipientCode,
        reference: params.reference,
        reason: params.reason || 'AJO ComFi withdrawal',
      }),
    });
    return data;
  }

  async verifyTransfer(reference: string) {
    const cleanRef = (reference || '').trim();
    if (!cleanRef) {
      throw new BadRequestException('Withdrawal reference is required');
    }

    const data = await this.request<{
      transfer_code?: string;
      reference?: string;
      status?: string;
      amount?: number;
      failures?: any;
      transferred_at?: string;
    }>(`/transfer/verify/${encodeURIComponent(cleanRef)}`);

    return data;
  }
}
