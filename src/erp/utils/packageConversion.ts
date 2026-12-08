export const PACKAGE_TYPES = ['Bag', 'Bottle', 'Packet', 'Box', 'Can', 'Piece'] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];

export const ALLOWED_BASE_STOCK_UNITS = [
  'kg',
  'g',
  'L',
  'ml',
  'pcs',
  'Bag',
  'Bottle',
  'Packet',
  'Box',
  'Can',
  'Piece',
] as const;

const METRIC_UNIT_CANONICAL: Record<string, string> = {
  kg: 'kg',
  kgs: 'kg',
  g: 'g',
  gram: 'g',
  grams: 'g',
  l: 'L',
  ltr: 'L',
  litre: 'L',
  litres: 'L',
  liter: 'L',
  liters: 'L',
  ml: 'ml',
};

const CONTAINER_UNIT_CANONICAL: Record<string, string> = {
  bag: 'Bag',
  bags: 'Bag',
  bottle: 'Bottle',
  bottles: 'Bottle',
  packet: 'Packet',
  packets: 'Packet',
  pkt: 'Packet',
  box: 'Box',
  boxes: 'Box',
  can: 'Can',
  cans: 'Can',
  piece: 'Piece',
  pieces: 'Piece',
  pcs: 'pcs',
  pc: 'pcs',
  unit: 'Piece',
  units: 'Piece',
  jar: 'Bottle',
  jars: 'Bottle',
  tin: 'Can',
  tins: 'Can',
  sachet: 'Packet',
  sachets: 'Packet',
};

const CONTAINER_UNITS = new Set(Object.keys(CONTAINER_UNIT_CANONICAL));

export function canonicalizeStockUnit(raw?: string | null): string | null {
  const clean = String(raw || '').trim();
  if (!clean || /^\d+(\.\d+)?$/.test(clean)) return null;
  const lower = clean.toLowerCase();
  return METRIC_UNIT_CANONICAL[lower] || CONTAINER_UNIT_CANONICAL[lower] || null;
}

export function isValidStockUnit(raw?: string | null): boolean {
  return canonicalizeStockUnit(raw) !== null;
}

export function normalizePackageType(raw?: string | null, fallbackUnit?: string | null): PackageType {
  const input = String(raw || fallbackUnit || '').trim().toLowerCase();
  if (input.startsWith('bag')) return 'Bag';
  if (input.startsWith('bottle') || input.startsWith('jar')) return 'Bottle';
  if (input.startsWith('packet') || input === 'pkt' || input.startsWith('sachet')) return 'Packet';
  if (input.startsWith('box')) return 'Box';
  if (input.startsWith('can') || input.startsWith('tin')) return 'Can';
  if (input.startsWith('piece') || input === 'pcs' || input === 'pc' || input === 'unit') return 'Piece';
  return 'Bag';
}

export function pluralizePackageType(pkgType: string, qty: number): string {
  const pkg = normalizePackageType(pkgType);
  if (Math.abs(qty) === 1) return pkg;
  if (pkg === 'Box') return 'Boxes';
  return `${pkg}s`;
}

export function roundQtyPrecision(val: number): number {
  return Math.round((Number(val) || 0) * 1_000_000) / 1_000_000;
}

export function validateProductUnitConfig(product: {
  packageType?: string | null;
  packSize?: number | string | null;
  unit?: string | null;
  baseStockUnit?: string | null;
}) {
  const rawBase = String(product?.baseStockUnit || '').trim();
  const rawUnit = String(product?.unit || '').trim();
  const baseCanonical = canonicalizeStockUnit(rawBase);
  const unitCanonical = canonicalizeStockUnit(rawUnit);
  const effectiveBaseUnit = baseCanonical || unitCanonical || null;
  const effectivePackUnit = unitCanonical || baseCanonical || null;
  const suggestedBaseStockUnit =
    baseCanonical ||
    unitCanonical ||
    (product?.packageType ? normalizePackageType(product.packageType) : 'kg');

  const reasons: string[] = [];
  if (rawBase && !baseCanonical) {
    reasons.push(`Invalid Base Stock Unit "${rawBase}" — expected "${suggestedBaseStockUnit}"`);
  } else if (!rawBase && !unitCanonical && !product?.packageType) {
    reasons.push('Missing base stock unit configuration');
  }
  if (rawUnit && !unitCanonical) {
    reasons.push(`Invalid measurement unit "${rawUnit}"`);
  }

  return {
    valid: reasons.length === 0,
    rawBaseStockUnit: rawBase,
    rawMeasurementUnit: rawUnit,
    effectiveBaseUnit,
    effectivePackUnit,
    suggestedBaseStockUnit,
    reason: reasons.length > 0 ? reasons.join('; ') : null,
  };
}

export function computeBaseUnitsPerPackage(product: {
  packageType?: string | null;
  packSize?: number | string | null;
  unit?: string | null;
  baseStockUnit?: string | null;
  baseUnitsPerPackage?: number | null;
}): number {
  if (product?.baseUnitsPerPackage != null && Number(product.baseUnitsPerPackage) > 0) {
    return Number(product.baseUnitsPerPackage);
  }
  const uInfo = validateProductUnitConfig(product);
  const rawBase = String(product?.baseStockUnit || '').trim().toLowerCase();
  const base = (canonicalizeStockUnit(rawBase) ? rawBase : (uInfo.effectiveBaseUnit || '')).toLowerCase();
  const pkgTypeLower = normalizePackageType(product?.packageType, product?.unit).toLowerCase();
  const packUnit = String(uInfo.effectivePackUnit || product?.unit || base || '').trim().toLowerCase();
  const packSizeNum = Number(product?.packSize ?? 1);
  const safePackSize = Number.isFinite(packSizeNum) && packSizeNum > 0 ? packSizeNum : 1;

  if (!base) return safePackSize;
  if (base === pkgTypeLower || CONTAINER_UNITS.has(base)) {
    if (['pcs', 'pc', 'piece', 'pieces'].includes(base) && ['pcs', 'pc', 'piece', 'pieces'].includes(packUnit)) {
      return safePackSize;
    }
    return 1;
  }
  if (packUnit === base) return safePackSize;
  if (packUnit === 'g' && base === 'kg') return roundQtyPrecision(safePackSize * 0.001);
  if (packUnit === 'kg' && base === 'g') return roundQtyPrecision(safePackSize * 1000);
  if (packUnit === 'ml' && (base === 'l' || base === 'ltr' || base === 'litre' || base === 'liter')) {
    return roundQtyPrecision(safePackSize * 0.001);
  }
  if ((packUnit === 'l' || packUnit === 'ltr' || packUnit === 'litre' || packUnit === 'liter') && base === 'ml') {
    return roundQtyPrecision(safePackSize * 1000);
  }
  return safePackSize;
}

export function baseQtyToPackages(baseQty: number, factor: number): number {
  const safeFactor = factor > 0 ? factor : 1;
  return roundQtyPrecision((Number(baseQty) || 0) / safeFactor);
}

export function packagesToBaseQty(packages: number, factor: number): number {
  const safeFactor = factor > 0 ? factor : 1;
  return roundQtyPrecision((Number(packages) || 0) * safeFactor);
}

export function formatPackageDescriptor(product: {
  packageType?: string | null;
  packSize?: number | null;
  unit?: string | null;
  baseStockUnit?: string | null;
}): string {
  const pkg = normalizePackageType(product?.packageType, product?.unit);
  const size = product?.packSize != null && Number(product.packSize) > 0 ? Number(product.packSize) : null;
  const uInfo = validateProductUnitConfig(product);
  const unitLabel = uInfo.effectivePackUnit || uInfo.effectiveBaseUnit || '';
  return size && unitLabel ? `${pkg} (${size} ${unitLabel})` : pkg;
}

export function formatPackageAndBaseDisplay(
  baseQty: number,
  product: {
    packageType?: string | null;
    packSize?: number | null;
    unit?: string | null;
    baseStockUnit?: string | null;
    baseUnitsPerPackage?: number | null;
  }
): {
  packages: number;
  baseQty: number;
  packageLabel: string;
  secondaryLabel: string;
  baseUnitLabel: string;
  factor: number;
  unitInvalidReason: string | null;
} {
  const factor = computeBaseUnitsPerPackage(product);
  const uInfo = validateProductUnitConfig(product);
  const pkgType = normalizePackageType(product?.packageType, product?.unit);
  const baseUnitLabel = uInfo.effectiveBaseUnit || pkgType;
  const packages = baseQtyToPackages(baseQty, factor);
  const pkgLabel = `${packages} ${pluralizePackageType(pkgType, packages)}`;
  const roundedBase = roundQtyPrecision(baseQty);
  return {
    packages,
    baseQty: roundedBase,
    packageLabel: pkgLabel,
    secondaryLabel: `${roundedBase} ${baseUnitLabel}`,
    baseUnitLabel,
    factor,
    unitInvalidReason: uInfo.reason,
  };
}
