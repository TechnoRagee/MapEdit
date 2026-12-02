/**
 * bulk_link.js - Bulk Link / URL Allocator Service
 * 
 * Supports pasting or uploading multiple links (one per line or CSV/TSV format).
 * Automatically matches each link to corresponding regions using detected or assigned
 * names (exact, normalized, URL slug extraction, and partial matching).
 * Includes duplicate detection, unmatched-link warnings, diff preview, and Undo support.
 */

export class BulkLinkService {
  /**
   * Normalizes a string for fuzzy/tolerant name matching:
   * Strips accents, lowercases, removes non-alphanumeric chars (spaces, hyphens, underscores).
   * e.g. "Uttara Kannada" -> "uttarakannada"
   * e.g. "Bidar_District" -> "bidardistrict"
   */
  static normalizeName(str) {
    if (!str || typeof str !== 'string') return '';
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  static levenshteinDistance(a, b) {
    if (a === b) return 0;
    if (!a) return (b || '').length;
    if (!b) return a.length;
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (a[i - 1] === b[j - 1]) dp[i][j] = dp[i - 1][j - 1];
        else dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
    return dp[m][n];
  }

  static stringSimilarity(a, b) {
    if (!a && !b) return 1.0;
    if (!a || !b) return 0.0;
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) return 1.0;
    return (maxLen - this.levenshteinDistance(a, b)) / maxLen;
  }

  /**
   * Comprehensive historical, linguistic, and OCR alias dictionary
   * Maps common spelling variants, colonial vs modern names, and OCR approximations.
   */
  static get DISTRICT_ALIASES() {
    return {
      'bellary': ['ballari', 'bellary'],
      'ballari': ['bellary', 'ballari'],
      'chamrajnagar': ['chamarajanagar', 'chamrajnagar', 'chamarajnagar'],
      'chamarajanagar': ['chamrajnagar', 'chamarajanagar', 'chamarajnagar'],
      'chamarajnagar': ['chamrajnagar', 'chamarajanagar', 'chamarajnagar'],
      'chikkaballapur': ['chikkaballapura', 'chikkaballapur', 'chikballapur'],
      'chikkaballapura': ['chikkaballapur', 'chikkaballapura', 'chikballapur'],
      'chikmagalur': ['chikkamagaluru', 'chikmagalur', 'chickmagalur'],
      'chikkamagaluru': ['chikmagalur', 'chikkamagaluru'],
      'bijapur': ['vijayapura', 'bijapur'],
      'vijayapura': ['bijapur', 'vijayapura'],
      'gulbarga': ['kalaburagi', 'gulbarga'],
      'kalaburagi': ['gulbarga', 'kalaburagi'],
      'belgaum': ['belagavi', 'belgaum'],
      'belagavi': ['belgaum', 'belagavi'],
      'bangalore': ['bengaluru', 'bangalore'],
      'bengaluru': ['bangalore', 'bengaluru'],
      'mysore': ['mysuru', 'mysore'],
      'mysuru': ['mysore', 'mysuru'],
      'shimoga': ['shivamogga', 'shimoga'],
      'shivamogga': ['shimoga', 'shivamogga'],
      'tumkur': ['tumakuru', 'tumkur'],
      'tumakuru': ['tumkur', 'tumakuru'],
      'dakshinakannada': ['rakshina', 'dakshinakannada', 'southcanara', 'mangalore', 'dakshina'],
      'dakshina': ['rakshina', 'dakshinakannada'],
      'uttarakannada': ['uttarakannada', 'northcanara', 'karwar'],
      'bangalorerural': ['rural', 'bangalorerural', 'bengalururural'],
      'bengalururural': ['rural', 'bangalorerural'],
      'ramanagara': ['rural', 'ramanagara', 'ramanagar']
    };
  }


  /**
   * Extracts a potential region/area name slug from a URL
   * Examples:
   * "https://en.wikipedia.org/wiki/Gulbarga" -> "Gulbarga"
   * "https://en.wikipedia.org/wiki/Uttara_Kannada" -> "Uttara Kannada"
   * "https://karnataka.gov.in/districts/bidar/" -> "bidar"
   * "https://example.com/item.html?name=Mysore" -> "Mysore"
   */
  static extractSlugFromUrl(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      let trimmed = url.trim();
      if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
        trimmed = 'https://' + trimmed;
      }
      const parsed = new URL(trimmed, 'https://example.com');

      // Check query params for common name indicators: name, district, region, id, q
      for (const param of ['name', 'district', 'region', 'area', 'q']) {
        const val = parsed.searchParams.get(param);
        if (val && val.trim().length > 1) {
          return decodeURIComponent(val.trim()).replace(/[_-]+/g, ' ');
        }
      }

      // Path slug
      let pathname = parsed.pathname || '';
      pathname = pathname.replace(/\/+$/, '');
      pathname = pathname.replace(/\.(html?|php|aspx?|jsp)$/i, '');

      const segments = pathname.split('/').filter(Boolean);
      if (segments.length === 0) return '';

      const lastSegment = segments[segments.length - 1];
      const decoded = decodeURIComponent(lastSegment);
      return decoded.replace(/[_-]+/g, ' ').trim();
    } catch {
      const clean = url.trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
      const parts = clean.split('/');
      const last = parts[parts.length - 1] || '';
      return decodeURIComponent(last).replace(/[_-]+/g, ' ').trim();
    }
  }

  /**
   * Parses raw text or CSV into structured link entries
   * Accepts:
   * - One URL per line
   * - CSV/TSV format: "Name,URL" or "URL,Name"
   */
  static parseInput(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    const results = [];

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];

      // Skip comments or pure header line if detected ("name,url" or "district,href")
      if (lineIndex === 0) {
        const lowerLine = line.toLowerCase();
        if ((lowerLine.includes('name') || lowerLine.includes('district') || lowerLine.includes('region')) &&
            (lowerLine.includes('url') || lowerLine.includes('link') || lowerLine.includes('href'))) {
          continue;
        }
      }

      // Check for delimiter (comma, tab, semicolon, pipe)
      let parts = null;
      if (line.includes('\t')) {
        parts = line.split('\t').map(s => s.trim());
      } else if (line.includes(';')) {
        parts = line.split(';').map(s => s.trim());
      } else if (line.includes('|')) {
        parts = line.split('|').map(s => s.trim());
      } else if (line.includes(',')) {
        // Simple CSV quote-aware split
        parts = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(s => s.replace(/^"|"$/g, '').trim());
      }

      let specifiedName = '';
      let url = '';

      if (parts && parts.length >= 2) {
        // Determine which part is the URL
        const isPart0Url = /^(https?:\/\/|\/|www\.)/i.test(parts[0]) || parts[0].includes('.com') || parts[0].includes('.org') || parts[0].includes('.in') || parts[0].includes('.gov');
        const isPart1Url = /^(https?:\/\/|\/|www\.)/i.test(parts[1]) || parts[1].includes('.com') || parts[1].includes('.org') || parts[1].includes('.in') || parts[1].includes('.gov');

        if (isPart0Url && !isPart1Url) {
          url = parts[0];
          specifiedName = parts[1];
        } else if (isPart1Url && !isPart0Url) {
          specifiedName = parts[0];
          url = parts[1];
        } else {
          // Default: first column is Name, second column is URL
          specifiedName = parts[0];
          url = parts[1];
        }
      } else {
        // Single column / line: assume URL or slug
        url = line;
      }

      // Normalize URL format
      if (url && !/^(https?:\/\/|\/|#|mailto:|tel:)/i.test(url) && (url.includes('.') || url.startsWith('www.'))) {
        url = 'https://' + url;
      }

      const detectedSlug = this.extractSlugFromUrl(url);

      results.push({
        lineNumber: lineIndex + 1,
        rawLine: line,
        specifiedName: specifiedName || '',
        url: url || '',
        detectedSlug: detectedSlug || ''
      });
    }

    return results;
  }

  /**
   * Matches parsed links to areas and returns preview diff with warnings & duplicates
   */
  static matchLinksToAreas(parsedEntries, areas = []) {
    const areaMapByExact = new Map();
    const areaMapByNorm = new Map();
    const allAreas = areas || [];

    allAreas.forEach(area => {
      const name = (area.name || '').trim();
      if (name) {
        areaMapByExact.set(name.toLowerCase(), area);
        const norm = this.normalizeName(name);
        if (norm) areaMapByNorm.set(norm, area);
      }
      if (area.id) {
        areaMapByExact.set(String(area.id).toLowerCase(), area);
        areaMapByNorm.set(this.normalizeName(String(area.id)), area);
      }
    });

    const matches = [];
    const unmatchedLinks = [];
    const duplicateMap = new Map(); // areaId -> [entries]
    const allocatedAreaIds = new Set();
    const seenUrls = new Set();
    const duplicateUrls = [];

    parsedEntries.forEach(entry => {
      // Check for URL duplication
      if (entry.url) {
        if (seenUrls.has(entry.url)) {
          duplicateUrls.push(entry);
        } else {
          seenUrls.add(entry.url);
        }
      }

      let matchedArea = null;
      let matchMethod = 'none';
      let confidence = 0;

      // 1. Try specifiedName if available
      if (entry.specifiedName) {
        const specNameLower = entry.specifiedName.toLowerCase();
        const specNameNorm = this.normalizeName(entry.specifiedName);
        if (areaMapByExact.has(specNameLower)) {
          matchedArea = areaMapByExact.get(specNameLower);
          matchMethod = 'csv-exact';
          confidence = 1.0;
        } else if (areaMapByNorm.has(specNameNorm)) {
          matchedArea = areaMapByNorm.get(specNameNorm);
          matchMethod = 'csv-normalized';
          confidence = 0.95;
        }
      }

      // 2. Try detectedSlug
      if (!matchedArea && entry.detectedSlug) {
        const slugLower = entry.detectedSlug.toLowerCase();
        const slugNorm = this.normalizeName(entry.detectedSlug);

        if (areaMapByExact.has(slugLower)) {
          matchedArea = areaMapByExact.get(slugLower);
          matchMethod = 'url-slug-exact';
          confidence = 1.0;
        } else if (areaMapByNorm.has(slugNorm)) {
          matchedArea = areaMapByNorm.get(slugNorm);
          matchMethod = 'url-slug-normalized';
          confidence = 0.95;
        }
      }

      // 3. Try District Aliases (historical variants, modern Kannada/Indian administrative names)
      if (!matchedArea) {
        const testKeys = [
          entry.specifiedName ? this.normalizeName(entry.specifiedName) : '',
          entry.detectedSlug ? this.normalizeName(entry.detectedSlug) : ''
        ].filter(Boolean);

        const aliasesDict = this.DISTRICT_ALIASES;
        for (const k of testKeys) {
          const aliasList = aliasesDict[k];
          if (aliasList && Array.isArray(aliasList)) {
            for (const alias of aliasList) {
              if (areaMapByNorm.has(alias)) {
                matchedArea = areaMapByNorm.get(alias);
                matchMethod = 'alias-lookup';
                confidence = 0.92;
                break;
              }
              // Also test alias against areas with substring
              const subMatch = allAreas.find(a => {
                const an = this.normalizeName(a.name);
                return an && (an === alias || an.includes(alias) || alias.includes(an));
              });
              if (subMatch) {
                matchedArea = subMatch;
                matchMethod = 'alias-partial';
                confidence = 0.90;
                break;
              }
            }
          }
          if (matchedArea) break;
        }
      }

      // 4. Substring / Token matching fallback
      if (!matchedArea) {
        const testNames = [entry.specifiedName, entry.detectedSlug].filter(Boolean);
        for (const testName of testNames) {
          const testNorm = this.normalizeName(testName);
          if (testNorm.length >= 3) {
            for (const area of allAreas) {
              const aNorm = this.normalizeName(area.name);
              if (aNorm && (aNorm.includes(testNorm) || testNorm.includes(aNorm))) {
                matchedArea = area;
                matchMethod = 'fuzzy-partial';
                confidence = 0.85;
                break;
              }
            }
          }
          if (matchedArea) break;
        }
      }

      // 5. Fuzzy Levenshtein edit-distance similarity
      if (!matchedArea) {
        const testNames = [entry.specifiedName, entry.detectedSlug].filter(Boolean);
        let bestArea = null;
        let bestSim = 0;
        for (const testName of testNames) {
          const testNorm = this.normalizeName(testName);
          if (testNorm.length >= 4) {
            for (const area of allAreas) {
              const aNorm = this.normalizeName(area.name);
              if (aNorm && aNorm.length >= 4) {
                const sim = this.stringSimilarity(testNorm, aNorm);
                if (sim > bestSim && sim >= 0.70) {
                  bestSim = sim;
                  bestArea = area;
                }
              }
            }
          }
        }
        if (bestArea && bestSim >= 0.70) {
          matchedArea = bestArea;
          matchMethod = 'fuzzy-levenshtein';
          confidence = Math.round(bestSim * 100) / 100;
        }
      }

      if (matchedArea) {
        // Track duplicate assignments to same area
        if (!duplicateMap.has(matchedArea.id)) {
          duplicateMap.set(matchedArea.id, []);
        }
        duplicateMap.get(matchedArea.id).push(entry);

        matches.push({
          areaId: matchedArea.id,
          areaName: matchedArea.name || 'Unnamed',
          oldHref: matchedArea.href || '',
          newHref: entry.url,
          matchType: matchMethod,
          confidence: confidence,
          entry: entry,
          isDuplicate: duplicateMap.get(matchedArea.id).length > 1
        });
        allocatedAreaIds.add(matchedArea.id);
      } else {
        unmatchedLinks.push({
          entry: entry,
          reason: 'No region name or slug matched'
        });
      }
    });

    // Mark matches that have multiple entries targeting same area
    const duplicates = [];
    duplicateMap.forEach((entries, areaId) => {
      if (entries.length > 1) {
        const area = allAreas.find(a => a.id === areaId);
        duplicates.push({
          areaId,
          areaName: area ? area.name : areaId,
          entries
        });
      }
    });

    // Mark isDuplicate in match items
    matches.forEach(m => {
      if (duplicateMap.get(m.areaId)?.length > 1) {
        m.isDuplicate = true;
      }
    });

    // Unmatched areas
    const unmatchedAreas = allAreas
      .filter(a => !allocatedAreaIds.has(a.id))
      .map(a => ({ id: a.id, name: a.name || 'Unnamed', href: a.href || '' }));

    return {
      totalInput: parsedEntries.length,
      matchedCount: matches.length,
      uniqueAreasMatched: allocatedAreaIds.size,
      unmatchedCount: unmatchedLinks.length,
      duplicateCount: duplicates.length,
      duplicateUrlCount: duplicateUrls.length,
      matches,
      unmatchedLinks,
      unmatchedAreas,
      duplicates
    };
  }

  /**
   * Applies matched links to project areas with undo snapshot
   */
  static applyLinks(project, matches) {
    if (!project || !matches || matches.length === 0) return 0;

    // Push snapshot so Undo (Ctrl+Z) restores all previous hrefs
    project.pushSnapshot('Bulk Link Allocation');

    let appliedCount = 0;
    const areas = project.areas || [];
    const areaMap = new Map(areas.map(a => [a.id, a]));

    matches.forEach(match => {
      const area = areaMap.get(match.areaId);
      if (area && match.newHref) {
        area.href = match.newHref;
        appliedCount++;
      }
    });

    project.emit('change', { source: 'bulk-link-applied' });
    return appliedCount;
  }
}

if (typeof window !== 'undefined') {
  window.BulkLinkService = BulkLinkService;
}

