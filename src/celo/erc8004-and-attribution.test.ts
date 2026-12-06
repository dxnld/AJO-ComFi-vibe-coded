import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { toDataSuffix } from '@celo/attribution-tags';
import { CeloAgentService, ERC8004_MAINNET } from './agent.service';
import { CELO_TEXTILE_CONTRACTS } from './textile.service';

describe('ERC-8004 agent manifest and Celo attribution', () => {
  const makeAgent = () =>
    new CeloAgentService(
      {} as any,
      { status: () => ({ network: 'Celo Mainnet', chainId: 42220 }) } as any,
      {} as any,
    );

  it('targets Celo Mainnet ERC-8004 Identity and Reputation registries', () => {
    assert.equal(ERC8004_MAINNET.chainId, 42220);
    assert.equal(
      ERC8004_MAINNET.identityRegistry,
      '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
    );
    assert.equal(
      ERC8004_MAINNET.reputationRegistry,
      '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63',
    );
  });

  it('builds valid EIP-8004 registration JSON and A2A agent card', () => {
    const agent = makeAgent();
    const origin = 'https://example.ajo-comfi.app';
    const reg = agent.buildRegistrationJson(origin);
    assert.equal(
      reg.type,
      'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    );
    assert.equal(reg.active, true);
    assert.ok(
      reg.services.some(
        (s) =>
          s.name === 'A2A' &&
          s.endpoint === `${origin}/.well-known/agent-card.json`,
      ),
    );
    assert.ok(
      reg.services.some(
        (s) => s.name === 'corridor-api' && s.endpoint === `${origin}/celo/fx/rate`,
      ),
    );

    const card = agent.buildAgentCard(origin);
    assert.equal(card.url, origin);
    assert.equal(card.skills.length, 2);
    assert.equal(card.skills[0].id, 'textile-fx-cngn-quote');
  });

  it('configures Textile FX Celo Mainnet contracts and generates ERC-8021 data suffix', () => {
    assert.equal(CELO_TEXTILE_CONTRACTS.chainId, 42220);
    assert.equal(
      CELO_TEXTILE_CONTRACTS.tokens.cNGN.address,
      '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f',
    );
    assert.equal(
      CELO_TEXTILE_CONTRACTS.tokens.USDC.address,
      '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
    );
    const suffix = toDataSuffix('ajo_comfi');
    assert.ok(typeof suffix === 'string' && suffix.startsWith('0x'));
    assert.ok(suffix.toLowerCase().endsWith('8021802180218021'));
  });
});
