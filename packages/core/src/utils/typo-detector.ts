/**
 * Typo Detection Utilities
 *
 * Custom implementation for detecting and suggesting corrections for email domain typos
 */

import { findClosestMatch, similarityScore } from './string-distance';

export const POPULAR_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'aol.com',
  'mail.com',
  'protonmail.com',
  'zoho.com',
  'yandex.com',
  'gmx.com',
  'live.com',
  'msn.com',
  'me.com',
  'mac.com',
  'comcast.net',
  'verizon.net',
  'att.net',
  'sbcglobal.net',
  'bellsouth.net',
  'cox.net',
  'earthlink.net',
  'charter.net',
  'optonline.net',
  'juno.com',
  'naver.com',
  'daum.net',
  'hanmail.net',
  'qq.com',
  '163.com',
  '126.com',
  'sina.com',
  'sohu.com',
  'yeah.net',
  'mail.ru',
  'inbox.ru',
  'bk.ru',
  'list.ru',
  'rambler.ru',
  'web.de',
  't-online.de',
  'freenet.de',
  'orange.fr',
  'laposte.net',
  'free.fr',
  'wanadoo.fr',
  'libero.it',
  'virgilio.it',
  'alice.it',
  'tiscali.it',
  'fastwebnet.it',
  'telenet.be',
  'skynet.be',
  'bluewin.ch',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'ig.com.br',
  'globo.com',
  'rediffmail.com',
  'sify.com',
  'in.com',
];

export const POPULAR_SECOND_LEVEL_DOMAINS = [
  'yahoo',
  'hotmail',
  'outlook',
  'gmail',
  'icloud',
  'aol',
  'mail',
  'live',
  'msn',
  'comcast',
  'verizon',
  'att',
  'sbcglobal',
  'bellsouth',
  'cox',
  'earthlink',
  'charter',
  'optonline',
  'gmx',
  'yandex',
  'zoho',
  'protonmail',
];

export const POPULAR_TOP_LEVEL_DOMAINS = [
  'com',
  'net',
  'org',
  'edu',
  'gov',
  'mil',
  'co.uk',
  'com.au',
  'com.tw',
  'ca',
  'co.nz',
  'de',
  'fr',
  'it',
  'ru',
  'jp',
  'nl',
  'kr',
  'se',
  'eu',
  'ie',
  'co.il',
  'co.in',
  'us',
  'at',
  'be',
  'dk',
  'hk',
  'es',
  'gr',
  'ch',
  'no',
  'cz',
  'in',
  'net.au',
  'info',
  'biz',
  'co.jp',
  'sg',
  'hu',
  'io',
  'co',
  'me',
  'tv',
  'cc',
  'ws',
  'name',
  'mobi',
  'asia',
  'tel',
  'travel',
  'pro',
  'aero',
  'coop',
  'museum',
  'jobs',
  'cat',
  'post',
  'app',
  'dev',
  'tech',
  'online',
  'site',
  'website',
  'store',
  'shop',
  'blog',
  'cloud',
  'email',
  'news',
  'media',
  'space',
  'world',
  'global',
  'digital',
  'network',
  'systems',
  'solutions',
  'services',
  'support',
  'help',
  'click',
  'link',
  'top',
  'xyz',
  'win',
  'bid',
  'download',
  'stream',
  'video',
  'photo',
  'pics',
  'pictures',
  'gallery',
  'design',
  'art',
  'music',
  'movie',
  'film',
  'radio',
  'live',
  'life',
  'love',
  'fun',
  'cool',
  'best',
  'new',
  'now',
  'today',
];

/**
 * Real mail-provider domains that look like typos of popular domains (e.g. ymail.com vs
 * gmail.com, hotmail.co.uk vs hotmail.com). They are never "corrected".
 * Each entry was checked to have MX records pointing at that provider's mail servers.
 */
export const KNOWN_PROVIDER_DOMAINS: ReadonlySet<string> = new Set([
  // Yahoo / AOL
  'ymail.com',
  'rocketmail.com',
  'aim.com',
  'yahoo.co.uk',
  'yahoo.co.in',
  'yahoo.co.jp',
  'yahoo.com.au',
  'yahoo.com.br',
  'yahoo.ca',
  'yahoo.de',
  'yahoo.es',
  'yahoo.fr',
  'yahoo.it',
  'sky.com',
  // Google
  'googlemail.com',
  // Microsoft
  'hotmail.co.uk',
  'hotmail.de',
  'hotmail.es',
  'hotmail.fr',
  'hotmail.it',
  'live.co.uk',
  'live.fr',
  'outlook.de',
  'outlook.fr',
  // Proton
  'protonmail.ch',
  'proton.me',
  'pm.me',
  // Other providers
  'hey.com',
  'fastmail.com',
  'fastmail.fm',
  'tutanota.com',
  'tutanota.de',
  'tuta.io',
  'tuta.com',
  'zohomail.com',
  'gmx.de',
  'gmx.net',
  'gmx.at',
  'gmx.ch',
  'yandex.ru',
  'ya.ru',
  'hushmail.com',
  'mailbox.org',
  'posteo.de',
  'posteo.net',
  'runbox.com',
  'foxmail.com',
  'sina.cn',
  '139.com',
  'email.com',
]);

export interface TypoSuggestion {
  full: string;
  address: string;
  domain: string;
}

export interface TypoDetectionOptions {
  domains?: string[];
  secondLevelDomains?: string[];
  topLevelDomains?: string[];
  threshold?: number;
}

/**
 * Split email into parts
 */
function splitEmail(email: string): { address: string; domain: string } | null {
  const parts = email.split('@');
  if (parts.length !== 2) {
    return null;
  }
  const [address = '', domain = ''] = parts;
  return { address, domain };
}

/**
 * Split domain into parts
 */
function splitDomain(domain: string): {
  secondLevel: string;
  topLevel: string;
} | null {
  const parts = domain.split('.');
  if (parts.length < 2) {
    return null;
  }

  // "gmail.com" -> gmail + com; "yahoo.co.uk" -> yahoo + co.uk
  const [secondLevel = '', ...topLevelParts] = parts;
  return {
    secondLevel,
    topLevel: topLevelParts.join('.'),
  };
}

/**
 * Detect typos in email domain and suggest corrections
 */
export function detectTypo(
  email: string,
  options: TypoDetectionOptions = {}
): TypoSuggestion | null {
  const {
    domains = POPULAR_DOMAINS,
    secondLevelDomains = POPULAR_SECOND_LEVEL_DOMAINS,
    topLevelDomains = POPULAR_TOP_LEVEL_DOMAINS,
    threshold = 0.7,
  } = options;

  const emailParts = splitEmail(email.toLowerCase().trim());
  if (!emailParts) {
    return null;
  }

  const { address, domain } = emailParts;

  if (domains.includes(domain) || KNOWN_PROVIDER_DOMAINS.has(domain)) {
    return null;
  }

  const closestDomain = findClosestMatch(domain, domains, threshold);
  if (closestDomain && closestDomain.match !== domain) {
    return {
      full: `${address}@${closestDomain.match}`,
      address,
      domain: closestDomain.match,
    };
  }

  const domainParts = splitDomain(domain);
  if (!domainParts) {
    return null;
  }

  const { secondLevel, topLevel } = domainParts;

  const closestSecondLevel = findClosestMatch(secondLevel, secondLevelDomains, threshold);
  const closestTopLevel = findClosestMatch(topLevel, topLevelDomains, threshold);

  if (!closestSecondLevel && !closestTopLevel) {
    return null;
  }

  const suggestedSecondLevel = closestSecondLevel ? closestSecondLevel.match : secondLevel;
  const suggestedTopLevel = closestTopLevel ? closestTopLevel.match : topLevel;
  const suggestedDomain = `${suggestedSecondLevel}.${suggestedTopLevel}`;

  if (suggestedDomain === domain) {
    return null;
  }

  return {
    full: `${address}@${suggestedDomain}`,
    address,
    domain: suggestedDomain,
  };
}

/**
 * Calculate confidence score for a typo suggestion
 */
export function calculateConfidence(originalDomain: string, suggestedDomain: string): number {
  return similarityScore(originalDomain, suggestedDomain);
}
