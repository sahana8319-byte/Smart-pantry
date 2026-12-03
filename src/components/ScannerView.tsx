import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';
import {
  AlertCircle,
  Barcode,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Leaf,
  Loader2,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import { buildSampleReceiptQRPayload } from '../data/sampleProducts';
import {
  ExpiryInfoType,
  PantryCategory,
  ReceiptProductDraft,
  StorageLocation,
} from '../types/pantry';
import {
  addDaysToTodayISO,
  formatReadableDate,
  PANTRY_CATEGORIES,
  STORAGE_LOCATIONS,
} from '../utils/expiry';
import { analyzeProduceItem, computeAutoProduceFreshness } from '../utils/produceFreshness';

interface ParsedReceiptState {
  storeName: string;
  billNumber: string;
  purchaseDate: string;
  currency?: string;
  subtotal?: number;
  discountTotal?: number;
  finalBillAmount?: number;
  billQualityWarning?: string;
  items: ReceiptProductDraft[];
}

interface ScannedBarcodeDraft {
  barcode: string;
  foundInDatabase: boolean;
  lookupNote: string;
  productName: string;
  productImage?: string;
  category: PantryCategory;
  quantity: string;
  unit: string;
  price: string;
  purchaseDate: string;
  storageLocation: StorageLocation;
  expiryType: ExpiryInfoType;
  expiryDate: string;
  leavePending: boolean;
}

function buildZxingReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return reader;
}

// Render crisp EAN-13 barcode SVG for quick desktop testing
const EAN13_L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];
const EAN13_G = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];
const EAN13_R = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];
const EAN13_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

function encodeEan13Bits(code: string): string | null {
  if (!/^\d{13}$/.test(code)) return null;
  const first = Number(code[0]);
  const parity = EAN13_PARITY[first];
  let bits = '101';
  for (let i = 1; i <= 6; i++) {
    const d = Number(code[i]);
    bits += parity[i - 1] === 'L' ? EAN13_L[d] : EAN13_G[d];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i++) {
    bits += EAN13_R[Number(code[i])];
  }
  bits += '101';
  return bits;
}

function generateEan13PngDataUrl(code: string): string | null {
  const bits = encodeEan13Bits(code);
  if (!bits || typeof document === 'undefined') return null;
  const barW = 4;
  const quiet = 28;
  const width = bits.length * barW + quiet * 2;
  const height = 180;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') {
      ctx.fillRect(quiet + i * barW, 20, barW, 120);
    }
  }
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(code, width / 2, 162);
  return canvas.toDataURL('image/png');
}

export const ScannerView: React.FC = () => {
  const { user } = useAuth();
  const { addItem, importReceiptItems, hasBillNumber, receipts, settings } = usePantry();

  const [activeTab, setActiveTab] = useState<'qr' | 'ai-bill'>('qr');
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerStatus, setScannerStatus] = useState<string | null>(null);
  const [sampleQrDataUrl, setSampleQrDataUrl] = useState<string | null>(null);
  const [samplePayloadJson, setSamplePayloadJson] = useState<string>('');
  const [sampleBarcodeCode, setSampleBarcodeCode] = useState<string>('3017620422003');
  const [manualBarcodeInput, setManualBarcodeInput] = useState<string>('');
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [barcodeDraft, setBarcodeDraft] = useState<ScannedBarcodeDraft | null>(null);
  const [savingBarcodeItem, setSavingBarcodeItem] = useState(false);

  const [parsedReceipt, setParsedReceipt] = useState<ParsedReceiptState | null>(null);

  const [billFilePreview, setBillFilePreview] = useState<string | null>(null);
  const [billFileName, setBillFileName] = useState<string>('');
  const [billFileSize, setBillFileSize] = useState<number>(0);
  const [billMimeType, setBillMimeType] = useState<string>('image/jpeg');
  const [isExtractingBill, setIsExtractingBill] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const zxingReaderRef = useRef<MultiFormatReader | null>(null);
  const extractLockRef = useRef(false);

  const sampleBarcodePng = useMemo(
    () => generateEan13PngDataUrl(sampleBarcodeCode),
    [sampleBarcodeCode]
  );

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    zxingReaderRef.current = buildZxingReader();
    return () => {
      stopCamera();
    };
  }, []);

  const populateParsedReceipt = (payload: {
    storeName?: unknown;
    billNumber?: unknown;
    purchaseDate?: unknown;
    currency?: unknown;
    subtotal?: unknown;
    discountTotal?: unknown;
    finalBillAmount?: unknown;
    billQualityWarning?: unknown;
    items: Array<Record<string, unknown>>;
  }) => {
    const billNumber = String(payload.billNumber ?? `BILL-${Date.now()}`);
    if (hasBillNumber(billNumber)) {
      setScannerError(
        `Receipt ${billNumber} was already imported. Duplicate receipt imports are prevented.`
      );
      return;
    }

    const billPurchaseDate = String(payload.purchaseDate ?? addDaysToTodayISO(0));

    const drafts: ReceiptProductDraft[] = payload.items.map((item, idx) => {
      const hasPrintedExpiry =
        typeof item.expiryDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate) &&
        item.expiryType === 'manufacturer';

      return {
        id: `draft-${Date.now()}-${idx}`,
        productName: String(item.productName ?? 'Unknown Product'),
        category: PANTRY_CATEGORIES.includes(item.category as PantryCategory)
          ? (item.category as PantryCategory)
          : 'Other groceries',
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
        unit: String(item.unit ?? 'pieces'),
        unitPrice: typeof item.unitPrice === 'number' ? item.unitPrice : undefined,
        price: typeof item.price === 'number' ? item.price : undefined,
        discount: typeof item.discount === 'number' ? item.discount : undefined,
        purchaseDate:
          typeof item.purchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.purchaseDate)
            ? item.purchaseDate
            : billPurchaseDate,
        // Never save guessed expiry dates as confirmed; default to null/pending unless explicitly printed
        expiryDate: hasPrintedExpiry ? String(item.expiryDate) : null,
        expiryType: hasPrintedExpiry ? 'manufacturer' : 'none',
        storageLocation: STORAGE_LOCATIONS.includes(item.storageLocation as StorageLocation)
          ? (item.storageLocation as StorageLocation)
          : 'Refrigerator',
        uncertain: Boolean(item.uncertain),
        notes: typeof item.notes === 'string' ? item.notes : undefined,
        selected: true,
      };
    });

    setBarcodeDraft(null);
    setParsedReceipt({
      storeName: String(payload.storeName ?? 'Grocery Store'),
      billNumber,
      purchaseDate: billPurchaseDate,
      currency:
        typeof payload.currency === 'string' && payload.currency.trim()
          ? payload.currency.trim()
          : settings.currencySymbol,
      subtotal: typeof payload.subtotal === 'number' ? payload.subtotal : undefined,
      discountTotal: typeof payload.discountTotal === 'number' ? payload.discountTotal : undefined,
      finalBillAmount:
        typeof payload.finalBillAmount === 'number' ? payload.finalBillAmount : undefined,
      billQualityWarning:
        typeof payload.billQualityWarning === 'string' && payload.billQualityWarning.trim()
          ? payload.billQualityWarning.trim()
          : undefined,
      items: drafts,
    });
    setScannerStatus(
      `Extracted ${drafts.length} products from ${String(
        payload.storeName ?? 'receipt'
      )} (${billNumber}). Review every line item and enter expiry dates manually or keep them as "Expiry date not set" before saving.`
    );
  };

  const handleBarcodeDetected = async (barcodeValue: string) => {
    const cleanCode = barcodeValue.trim();
    setScannerError(null);
    setScannerStatus(null);
    setParsedReceipt(null);

    if (!/^[0-9A-Za-z\-]{4,32}$/.test(cleanCode)) {
      setScannerError(`Scanned code "${cleanCode}" is not a recognized product barcode format.`);
      return;
    }

    const today = addDaysToTodayISO(0);

    // Demo Mode or unauthenticated preview fallback: open editable barcode draft cleanly without faking prices/expiry
    if (!auth.currentUser || user?.isDemoSession) {
      const demoCatalog: Record<string, { name: string; category: PantryCategory; qty: string; unit: string }> = {
        '3017620422003': { name: 'Ferrero Nutella Hazelnut Spread', category: 'Snacks', qty: '350', unit: 'g' },
        '0030000010402': { name: 'Quaker Old Fashioned Rolled Oats', category: 'Grains and cereals', qty: '1', unit: 'kg' },
        '8901058851754': { name: 'Maggi 2-Minute Noodles Pack', category: 'Snacks', qty: '280', unit: 'g' },
      };
      const demoHit = demoCatalog[cleanCode];
      setBarcodeDraft({
        barcode: cleanCode,
        foundInDatabase: Boolean(demoHit),
        lookupNote: demoHit
          ? 'Demo barcode match loaded. Price and expiry date are never encoded in barcodes—please enter them manually or leave expiry pending.'
          : 'Barcode captured in Demo Mode. Sign in with Google/Email for live Open Food Facts lookup, or enter product details below.',
        productName: demoHit?.name ?? '',
        category: demoHit?.category ?? 'Other groceries',
        quantity: demoHit?.qty ?? '1',
        unit: demoHit?.unit ?? 'pieces',
        price: '',
        purchaseDate: today,
        storageLocation: settings.defaultStorageLocation,
        expiryType: 'none',
        expiryDate: '',
        leavePending: true,
      });
      setScannerStatus(`Barcode ${cleanCode} captured. Verify product info and add expiry date below.`);
      return;
    }

    setLookingUpBarcode(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/products/lookup-barcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ barcode: cleanCode }),
      });
      const rawText = await response.text();
      let data: {
        found?: boolean;
        barcode?: string;
        productName?: string;
        category?: PantryCategory;
        quantity?: number | null;
        unit?: string | null;
        imageUrl?: string;
        message?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        // non-json handled
      }

      if (!response.ok) {
        setBarcodeDraft({
          barcode: cleanCode,
          foundInDatabase: false,
          lookupNote:
            data.error ||
            'Barcode captured, but automatic lookup failed. Enter product details manually below.',
          productName: '',
          category: 'Other groceries',
          quantity: '1',
          unit: 'pieces',
          price: '',
          purchaseDate: today,
          storageLocation: settings.defaultStorageLocation,
          expiryType: 'none',
          expiryDate: '',
          leavePending: true,
        });
        return;
      }

      setBarcodeDraft({
        barcode: cleanCode,
        foundInDatabase: Boolean(data.found),
        lookupNote: data.found
          ? 'Product details retrieved from Open Food Facts. Barcodes do not contain price or expiry date—please enter them below or leave expiry pending.'
          : data.message ||
            'Barcode scanned, but not found in Open Food Facts. Enter product name, quantity, price, and expiry date manually.',
        productName: data.productName ?? '',
        productImage: data.imageUrl,
        category:
          data.category && PANTRY_CATEGORIES.includes(data.category)
            ? data.category
            : 'Other groceries',
        quantity: data.quantity ? String(data.quantity) : '1',
        unit: data.unit ?? 'pieces',
        price: '',
        purchaseDate: today,
        storageLocation: settings.defaultStorageLocation,
        expiryType: 'none',
        expiryDate: '',
        leavePending: true,
      });
      setScannerStatus(
        data.found
          ? `Found "${data.productName}" for barcode ${cleanCode}. Add price and expiry date before saving.`
          : `Captured barcode ${cleanCode}. Complete missing product information below.`
      );
    } catch {
      setBarcodeDraft({
        barcode: cleanCode,
        foundInDatabase: false,
        lookupNote: 'Offline or network error during lookup. Enter product details manually.',
        productName: '',
        category: 'Other groceries',
        quantity: '1',
        unit: 'pieces',
        price: '',
        purchaseDate: today,
        storageLocation: settings.defaultStorageLocation,
        expiryType: 'none',
        expiryDate: '',
        leavePending: true,
      });
    } finally {
      setLookingUpBarcode(false);
    }
  };

  const resolveAuthorizedUrl = async (url: string) => {
    if (!auth.currentUser) {
      setScannerError(
        `Scanned URL (${url.slice(0, 60)}...) requires signing in with Google or Email to verify if it is an authorized receipt-data endpoint.`
      );
      return;
    }

    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/receipts/fetch-authorized', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ url }),
      });

      const rawText = await response.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        // Non-JSON response handled below
      }

      if (!response.ok) {
        setScannerError(
          typeof data.error === 'string'
            ? data.error
            : rawText.trim().startsWith('<')
              ? `Server returned an unexpected HTML response (HTTP ${response.status}). Please retry after signing in.`
              : 'Could not resolve authorized receipt data from this URL.'
        );
        return;
      }

      if (Array.isArray(data.items)) {
        populateParsedReceipt({
          storeName: data.storeName,
          billNumber: data.billNumber,
          purchaseDate: data.purchaseDate,
          currency: data.currency,
          items: data.items as Array<Record<string, unknown>>,
        });
      } else {
        setScannerError('Receipt endpoint returned an unexpected payload.');
      }
    } catch {
      setScannerError('Network error while checking the scanned receipt URL.');
    }
  };

  const handleDecodedCode = (rawText: string) => {
    setScannerError(null);
    setScannerStatus(null);

    const trimmed = rawText.trim();

    if (
      trimmed.startsWith('upi://') ||
      trimmed.startsWith('PAYTM') ||
      trimmed.startsWith('000201')
    ) {
      setScannerError(
        'This QR code contains payment information (UPI/EMV payment link), not grocery or product data.'
      );
      return;
    }

    // 1) Smart Pantry structured receipt QR JSON
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && parsed.format === 'SMART_PANTRY_RECEIPT_V1' && Array.isArray(parsed.items)) {
        populateParsedReceipt(parsed);
        return;
      }
    } catch {
      // Not JSON — check URL or barcode next
    }

    // 2) HTTPS authorized receipt URL
    if (/^https:\/\//i.test(trimmed)) {
      void resolveAuthorizedUrl(trimmed);
      return;
    }

    if (/^http:\/\//i.test(trimmed)) {
      setScannerError(
        'Insecure HTTP URLs are not supported for receipt import. Only HTTPS authorized receipt endpoints, retail barcodes, or Smart Pantry receipt QR codes can be scanned.'
      );
      return;
    }

    // 3) 1D retail product barcode (EAN-13 / UPC-A / EAN-8 / Code-128) or plain product SKU code
    if (/^[0-9A-Za-z\-]{4,32}$/.test(trimmed)) {
      void handleBarcodeDetected(trimmed);
      return;
    }

    setScannerError(
      'Unrecognized QR or barcode payload. Supported inputs: retail product barcodes (EAN/UPC), Smart Pantry QR receipts, and authorized HTTPS receipt URLs.'
    );
  };

  const tryDecodeCanvas = (canvas: HTMLCanvasElement): string | null => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // 1) Fast jsQR check (QR codes)
    const direct = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (direct?.data) return direct.data;

    // 2) ZXing MultiFormatReader (1D barcodes: EAN-13, UPC-A, EAN-8, Code-128 + QR)
    try {
      const reader = zxingReaderRef.current ?? buildZxingReader();
      const luminance = new HTMLCanvasElementLuminanceSource(canvas);
      const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
      const res = reader.decode(bitmap);
      if (res?.getText()) return res.getText();
    } catch {
      // Not detected in native contrast pass — try high-contrast binarized jsQR fallback
    }

    const pixels = new Uint8ClampedArray(imageData.data);
    for (let i = 0; i < pixels.length; i += 4) {
      const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      const bin = lum < 140 ? 0 : 255;
      pixels[i] = bin;
      pixels[i + 1] = bin;
      pixels[i + 2] = bin;
      pixels[i + 3] = 255;
    }
    const binarized = jsQR(pixels, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (binarized?.data) return binarized.data;

    return null;
  };

  const startCamera = async () => {
    setScannerError(null);
    setScannerStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera access is not supported in this browser. Try uploading an image.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          scanVideoFrame();
        }
      });
    } catch {
      setScannerError(
        'Could not access the camera. Check browser camera permissions or upload a QR/barcode image below.'
      );
    }
  };

  const scanVideoFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const decoded = tryDecodeCanvas(canvas);
        if (decoded) {
          stopCamera();
          handleDecodedCode(decoded);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanVideoFrame);
  };

  const handleCodeImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScannerError(null);
    setScannerStatus(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        const scaleDown =
          Math.max(img.width, img.height) > maxDim
            ? maxDim / Math.max(img.width, img.height)
            : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scaleDown));
        canvas.height = Math.max(1, Math.round(img.height * scaleDown));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let decoded = tryDecodeCanvas(canvas);

        if (!decoded && Math.max(img.width, img.height) < 900) {
          const upscale = document.createElement('canvas');
          upscale.width = img.width * 2;
          upscale.height = img.height * 2;
          const uCtx = upscale.getContext('2d');
          if (uCtx) {
            uCtx.imageSmoothingEnabled = false;
            uCtx.fillStyle = '#FFFFFF';
            uCtx.fillRect(0, 0, upscale.width, upscale.height);
            uCtx.drawImage(img, 0, 0, upscale.width, upscale.height);
            decoded = tryDecodeCanvas(upscale);
          }
        }

        if (decoded) {
          handleDecodedCode(decoded);
        } else {
          setScannerError(
            'No readable QR code or barcode was detected in the uploaded image. Try a sharper image or enter the barcode digits manually.'
          );
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGenerateSampleQr = async () => {
    const payload = buildSampleReceiptQRPayload();
    const json = JSON.stringify(payload);
    setSamplePayloadJson(json);
    const dataUrl = await QRCode.toDataURL(json, {
      width: 640,
      margin: 4,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#FFFFFF' },
    });
    setSampleQrDataUrl(dataUrl);
    setScannerError(null);
    setScannerStatus(
      `Generated sample QR for ${payload.billNumber}. Download it and upload it via "Upload QR / Barcode", or click "Decode This QR Now".`
    );
  };

  const handleSaveBarcodeDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeDraft) return;
    setScannerError(null);

    const trimmedName = barcodeDraft.productName.trim();
    const parsedQty = Number(barcodeDraft.quantity);
    const parsedPrice =
      barcodeDraft.price.trim() === '' ? undefined : Number(barcodeDraft.price);

    if (trimmedName.length < 2) {
      setScannerError('Enter a product name (at least 2 characters) before saving.');
      return;
    }
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      setScannerError('Quantity must be greater than 0.');
      return;
    }
    if (!barcodeDraft.leavePending && !barcodeDraft.expiryDate) {
      setScannerError('Enter an expiry date or check "Leave expiry date pending".');
      return;
    }
    if (parsedPrice !== undefined && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      setScannerError('Enter a valid non-negative price or leave price blank.');
      return;
    }

    const produceCheck = analyzeProduceItem(
      trimmedName,
      barcodeDraft.category,
      barcodeDraft.storageLocation,
      barcodeDraft.purchaseDate
    );

    const effType: ExpiryInfoType = barcodeDraft.leavePending ? 'none' : barcodeDraft.expiryType;
    const effDate = effType === 'none' ? null : barcodeDraft.expiryDate;

    setSavingBarcodeItem(true);
    try {
      await addItem({
        productName: trimmedName,
        productImage: barcodeDraft.productImage,
        category: barcodeDraft.category,
        quantity: parsedQty,
        unit: barcodeDraft.unit.trim() || 'pieces',
        purchaseDate: barcodeDraft.purchaseDate,
        expiryDate: effDate,
        expiryType: effType,
        storageLocation: barcodeDraft.storageLocation,
        price: parsedPrice,
        freshnessStatus: produceCheck.isProduce
          ? computeAutoProduceFreshness(effDate)
          : undefined,
      });
      setScannerStatus(
        `Saved "${trimmedName}" (barcode ${barcodeDraft.barcode}) to My Pantry${
          effType === 'none' ? ' with pending expiry reminder.' : '.'
        }`
      );
      setBarcodeDraft(null);
      setManualBarcodeInput('');
    } catch {
      // Surfaced via PantryContext
    } finally {
      setSavingBarcodeItem(false);
    }
  };

  const handleBillFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScannerError(null);
    setScannerStatus(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setScannerError('Please upload a JPG, PNG, WebP image or PDF grocery bill.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setScannerError('Grocery bill file must be under 10 MB.');
      return;
    }

    setBillMimeType(file.type);
    setBillFileName(file.name);
    setBillFileSize(file.size);
    const reader = new FileReader();
    reader.onload = () => {
      setBillFilePreview(String(reader.result));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExtractWithGemini = async () => {
    if (!billFilePreview || extractLockRef.current || isExtractingBill) return;
    setScannerError(null);
    setScannerStatus(null);

    if (!auth.currentUser || user?.isDemoSession) {
      setScannerError(
        'Please sign in with Google or a verified Email account to run server-side Gemini AI grocery bill extraction.'
      );
      return;
    }

    extractLockRef.current = true;
    setIsExtractingBill(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/receipts/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageBase64: billFilePreview,
          mimeType: billMimeType,
          todayIso: addDaysToTodayISO(0),
        }),
      });

      const rawText = await response.text();
      let data: {
        error?: string;
        errorCode?: string;
        storeName?: string;
        billNumber?: string;
        purchaseDate?: string;
        currency?: string;
        subtotal?: number;
        discountTotal?: number;
        finalBillAmount?: number;
        billQualityWarning?: string;
        items?: Array<Record<string, unknown>>;
      } = {};

      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        // Non-JSON response handled below
      }

      if (!response.ok) {
        const codeTag = data.errorCode ? ` [${data.errorCode}]` : '';
        setScannerError(
          (data.error
            ? `${data.error}${codeTag}`
            : rawText.trim().startsWith('<')
              ? `The AI extraction service returned an HTML error page (HTTP ${response.status}). Check your Gemini API key in Settings > Secrets.`
              : `Could not extract products from this grocery bill (HTTP ${response.status}).`)
        );
        return;
      }

      if (!Array.isArray(data.items) || data.items.length === 0) {
        setScannerError(
          'Gemini AI did not find any grocery line items in this file. Try a clearer photo or PDF receipt.'
        );
        return;
      }

      populateParsedReceipt({
        storeName: data.storeName,
        billNumber: data.billNumber,
        purchaseDate: data.purchaseDate,
        currency: data.currency,
        subtotal: data.subtotal,
        discountTotal: data.discountTotal,
        finalBillAmount: data.finalBillAmount,
        billQualityWarning: data.billQualityWarning,
        items: data.items,
      });
    } catch (err) {
      setScannerError(
        err instanceof Error
          ? `Failed to reach the backend AI extraction service: ${err.message}`
          : 'Failed to reach the backend AI extraction service.'
      );
    } finally {
      extractLockRef.current = false;
      setIsExtractingBill(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedReceipt) return;
    const chosen = parsedReceipt.items.filter((i) => i.selected);
    if (chosen.length === 0) {
      setScannerError('Select at least one product to import.');
      return;
    }

    const invalidName = chosen.find((i) => i.productName.trim().length < 2);
    if (invalidName) {
      setScannerError('Every selected product name must be at least 2 characters long.');
      return;
    }

    const invalidQty = chosen.find((i) => !Number.isFinite(i.quantity) || i.quantity <= 0);
    if (invalidQty) {
      setScannerError(`Enter a valid quantity greater than 0 for "${invalidQty.productName}".`);
      return;
    }

    if (user && !user.isDemoSession && !user.emailVerified) {
      setScannerError('Please verify your email address first before saving to Cloud Firestore.');
      return;
    }

    setIsImporting(true);
    const itemsSum = chosen.reduce((sum, item) => sum + (item.price ?? 0), 0);
    const finalTotal =
      parsedReceipt.finalBillAmount !== undefined && parsedReceipt.finalBillAmount >= 0
        ? parsedReceipt.finalBillAmount
        : Math.round(itemsSum * 100) / 100;

    try {
      const result = await importReceiptItems(
        {
          storeName: parsedReceipt.storeName,
          billNumber: parsedReceipt.billNumber,
          purchaseDate: parsedReceipt.purchaseDate,
          currency: parsedReceipt.currency,
          subtotal: parsedReceipt.subtotal,
          discountTotal: parsedReceipt.discountTotal,
          totalAmount: finalTotal,
          products: chosen.map((c) => ({
            productName: c.productName.trim(),
            quantity: c.quantity,
            unit: c.unit,
            unitPrice: c.unitPrice,
            price: c.price,
            discount: c.discount,
            expiryDate: c.expiryType === 'none' ? null : c.expiryDate,
            expiryType: c.expiryType,
            category: c.category,
          })),
        },
        chosen.map((c) => {
          const effDate = c.expiryType === 'none' ? null : c.expiryDate;
          const produce = analyzeProduceItem(
            c.productName,
            c.category,
            c.storageLocation,
            c.purchaseDate || parsedReceipt.purchaseDate
          );
          return {
            productName: c.productName.trim(),
            category: c.category,
            quantity: c.quantity,
            unit: c.unit,
            purchaseDate: c.purchaseDate || parsedReceipt.purchaseDate,
            expiryDate: effDate,
            expiryType: c.expiryType,
            storageLocation: c.storageLocation,
            price: c.price,
            unitPrice: c.unitPrice,
            discount: c.discount,
            freshnessStatus: produce.isProduce
              ? computeAutoProduceFreshness(effDate)
              : undefined,
          };
        })
      );

      if (!result.ok) {
        setScannerError(result.error ?? 'Failed to import receipt.');
        return;
      }

      const pendingCount = chosen.filter((c) => c.expiryType === 'none' || !c.expiryDate).length;
      setScannerStatus(
        `Imported ${chosen.length} products from ${parsedReceipt.storeName} (${parsedReceipt.billNumber}) into My Pantry.${
          pendingCount > 0
            ? ` ${pendingCount} item(s) saved with pending expiry dates so you can update them anytime.`
            : ''
        }`
      );
      setParsedReceipt(null);
    } finally {
      setIsImporting(false);
    }
  };

  const barcodeProduceAnalysis = barcodeDraft
    ? analyzeProduceItem(
        barcodeDraft.productName,
        barcodeDraft.category,
        barcodeDraft.storageLocation,
        barcodeDraft.purchaseDate
      )
    : null;

  const parsedItemsSum = parsedReceipt
    ? Math.round(
        parsedReceipt.items
          .filter((i) => i.selected)
          .reduce((sum, i) => sum + (i.price ?? 0), 0) * 100
      ) / 100
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            QR, Barcode &amp; Grocery Bill Scanner
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Scan retail product barcodes (EAN/UPC), receipt QR codes, or upload grocery bill
            images/PDFs for line-by-line AI extraction.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#EEF2EC] p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('qr')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'qr' ? 'bg-white text-[#141D16] shadow-xs' : 'text-[#4B584E]'
            }`}
          >
            <Barcode className="h-3.5 w-3.5" />
            QR &amp; Barcode Scanner
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ai-bill')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'ai-bill' ? 'bg-white text-[#141D16] shadow-xs' : 'text-[#4B584E]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Bill Image &amp; PDF Reader
          </button>
        </div>
      </div>

      {scannerError && (
        <div
          role="alert"
          className="sticky top-16 z-10 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-4 text-xs font-semibold text-red-900 shadow-xs"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
          <span>{scannerError}</span>
        </div>
      )}

      {scannerStatus && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{scannerStatus}</span>
        </div>
      )}

      {activeTab === 'qr' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Camera, Image Upload & Manual Barcode Entry */}
          <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#141D16]">
                  Scan or Upload QR / Product Barcode
                </h2>
                <p className="text-xs text-[#4B584E]">
                  Decodes EAN-13, UPC-A, EAN-8, Code-128 barcodes and Smart Pantry QR codes via
                  camera or uploaded image.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    Open Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 cursor-pointer"
                  >
                    Stop Camera
                  </button>
                )}

                <label className="inline-flex items-center gap-2 rounded-lg border border-[#D4DDD1] bg-white px-3.5 py-2 text-xs font-semibold text-[#141D16] hover:bg-[#F3F5F2] cursor-pointer">
                  <Upload className="h-4 w-4 text-[#14532D]" />
                  Upload QR / Barcode
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCodeImageUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {cameraActive ? (
              <div className="relative overflow-hidden rounded-xl border border-[#E3E7E1] bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="aspect-video w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-40 w-64 rounded-2xl border-2 border-emerald-400/90" />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD6C8] bg-[#F8F9F7] px-6 py-10 text-center">
                <div className="flex items-center gap-3 text-[#14532D]">
                  <QrCode className="h-9 w-9" />
                  <Barcode className="h-9 w-9" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#141D16]">
                  Ready to scan a product barcode or receipt QR code
                </p>
                <p className="mt-1 max-w-md text-xs text-[#4B584E]">
                  Retail barcodes retrieve verified product details from Open Food Facts without
                  inventing price or expiry dates—you enter or verify missing info before saving.
                </p>
              </div>
            )}

            {/* Manual Barcode Lookup Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualBarcodeInput.trim()) {
                  void handleBarcodeDetected(manualBarcodeInput);
                }
              }}
              className="flex flex-col gap-2 border-t border-[#E3E7E1] pt-4 sm:flex-row"
            >
              <input
                type="text"
                value={manualBarcodeInput}
                onChange={(e) => setManualBarcodeInput(e.target.value)}
                placeholder="Or type a barcode number (e.g. 3017620422003)..."
                className="flex-1 rounded-lg border border-[#D4DDD1] px-3 py-2 text-xs font-mono focus:border-[#14532D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookingUpBarcode || !manualBarcodeInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#14532D] bg-[#F0F7F2] px-4 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] disabled:opacity-50 cursor-pointer"
              >
                {lookingUpBarcode ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Looking up...
                  </>
                ) : (
                  <>
                    <Barcode className="h-3.5 w-3.5" />
                    Lookup Barcode
                  </>
                )}
              </button>
            </form>

            {/* Editable Barcode Product Verification Card */}
            {barcodeDraft && (
              <form
                onSubmit={handleSaveBarcodeDraft}
                className="rounded-xl border border-[#14532D]/30 bg-[#FBFDFB] p-4 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E3E7E1] pb-3">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#14532D]">
                      Barcode: {barcodeDraft.barcode}
                    </div>
                    <h3 className="font-display text-base font-bold text-[#141D16]">
                      Verify &amp; Complete Product Details
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBarcodeDraft(null)}
                    className="text-xs font-medium text-[#4B584E] hover:text-red-700 cursor-pointer"
                  >
                    Discard
                  </button>
                </div>

                <div className="flex items-start gap-2.5 rounded-lg border border-[#D4DDD1] bg-[#F0F7F2] p-3 text-xs text-[#14532D]">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{barcodeDraft.lookupNote}</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#141D16] mb-1">
                      Product Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={barcodeDraft.productName}
                      onChange={(e) =>
                        setBarcodeDraft((prev) =>
                          prev ? { ...prev, productName: e.target.value } : null
                        )
                      }
                      placeholder="Enter product name"
                      className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#141D16] mb-1">
                      Category
                    </label>
                    <select
                      value={barcodeDraft.category}
                      onChange={(e) =>
                        setBarcodeDraft((prev) =>
                          prev ? { ...prev, category: e.target.value as PantryCategory } : null
                        )
                      }
                      className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs"
                    >
                      {PANTRY_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#141D16] mb-1">
                      Storage Location
                    </label>
                    <select
                      value={barcodeDraft.storageLocation}
                      onChange={(e) =>
                        setBarcodeDraft((prev) =>
                          prev
                            ? { ...prev, storageLocation: e.target.value as StorageLocation }
                            : null
                        )
                      }
                      className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs"
                    >
                      {STORAGE_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#141D16] mb-1">
                        Quantity
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.1"
                        required
                        value={barcodeDraft.quantity}
                        onChange={(e) =>
                          setBarcodeDraft((prev) =>
                            prev ? { ...prev, quantity: e.target.value } : null
                          )
                        }
                        className="w-full rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#141D16] mb-1">
                        Unit
                      </label>
                      <input
                        type="text"
                        required
                        value={barcodeDraft.unit}
                        onChange={(e) =>
                          setBarcodeDraft((prev) =>
                            prev ? { ...prev, unit: e.target.value } : null
                          )
                        }
                        className="w-full rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#141D16] mb-1">
                        Price (Optional)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={barcodeDraft.price}
                        onChange={(e) =>
                          setBarcodeDraft((prev) =>
                            prev ? { ...prev, price: e.target.value } : null
                          )
                        }
                        placeholder="Not in barcode"
                        className="w-full rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-2 text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#141D16] mb-1">
                      Purchase Date
                    </label>
                    <input
                      type="date"
                      required
                      value={barcodeDraft.purchaseDate}
                      onChange={(e) =>
                        setBarcodeDraft((prev) =>
                          prev ? { ...prev, purchaseDate: e.target.value } : null
                        )
                      }
                      className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#141D16] mb-1">
                      Expiry Date (Manual Entry)
                    </label>
                    {!barcodeDraft.leavePending ? (
                      <input
                        type="date"
                        required
                        value={barcodeDraft.expiryDate}
                        onChange={(e) =>
                          setBarcodeDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  expiryDate: e.target.value,
                                  expiryType:
                                    prev.expiryType === 'none'
                                      ? 'manufacturer'
                                      : prev.expiryType,
                                }
                              : null
                          )
                        }
                        className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs tabular-nums"
                      />
                    ) : (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                        Expiry date not set — pending reminder queued
                      </div>
                    )}
                    <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#4B584E] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={barcodeDraft.leavePending}
                        onChange={(e) =>
                          setBarcodeDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  leavePending: e.target.checked,
                                  expiryType: e.target.checked
                                    ? 'none'
                                    : barcodeProduceAnalysis?.isProduce
                                      ? 'estimated'
                                      : 'manufacturer',
                                }
                              : null
                          )
                        }
                        className="h-3.5 w-3.5 accent-[#14532D]"
                      />
                      Leave expiry pending (remind me later)
                    </label>
                  </div>
                </div>

                {barcodeProduceAnalysis?.isProduce && (
                  <div className="space-y-1 rounded-lg border border-[#C6DEC9] bg-[#F3FAF4] p-2.5 text-xs text-[#14532D]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <Leaf className="h-3.5 w-3.5" />
                        Suggested {barcodeProduceAnalysis.produceKind} date:{' '}
                        <strong className="font-mono">
                          {formatReadableDate(barcodeProduceAnalysis.suggestedUseByDate)}
                        </strong>{' '}
                        (ESTIMATED DATE)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBarcodeDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  leavePending: false,
                                  expiryType: 'estimated',
                                  expiryDate: barcodeProduceAnalysis.suggestedUseByDate,
                                }
                              : null
                          )
                        }
                        className="rounded bg-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Use Estimated Date
                      </button>
                    </div>
                    <p className="text-[11px] text-[#3C4D40]">
                      Estimate only — not a guaranteed food-safety expiry date; inspect produce
                      before consuming.
                    </p>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingBarcodeItem}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60 cursor-pointer"
                  >
                    {savingBarcodeItem && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Product to Pantry
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Sample Generators & History */}
          <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-5 space-y-5">
            {/* Sample Product Barcode Tester */}
            <div className="space-y-3 border-b border-[#E3E7E1] pb-5">
              <div>
                <h2 className="font-display text-base font-semibold text-[#141D16]">
                  Test Product Barcode (EAN-13)
                </h2>
                <p className="mt-1 text-xs text-[#4B584E]">
                  Download a scannable product barcode PNG and test Open Food Facts lookup + manual
                  expiry entry.
                </p>
              </div>

              <select
                aria-label="Sample retail product barcode"
                value={sampleBarcodeCode}
                onChange={(e) => setSampleBarcodeCode(e.target.value)}
                className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16]"
              >
                <option value="3017620422003">3017620422003 — Nutella Spread</option>
                <option value="0030000010402">0030000010402 — Quaker Rolled Oats</option>
                <option value="8901058851754">8901058851754 — Maggi Noodles Pack</option>
              </select>

              {sampleBarcodePng && (
                <div className="flex flex-col items-center rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-3 space-y-2.5">
                  <img
                    src={sampleBarcodePng}
                    alt={`Sample EAN-13 barcode ${sampleBarcodeCode}`}
                    className="h-24 w-auto rounded border border-[#E3E7E1] bg-white p-1.5"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <a
                      href={sampleBarcodePng}
                      download={`barcode-${sampleBarcodeCode}.png`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] bg-white px-3 py-1.5 text-xs font-medium text-[#141D16] hover:bg-[#F3F5F2]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Barcode PNG
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleBarcodeDetected(sampleBarcodeCode)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
                    >
                      Lookup Barcode Now
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Sample Receipt QR Generator */}
            <div className="space-y-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#141D16]">
                  Sample Grocery Receipt QR Generator
                </h2>
                <p className="mt-1 text-xs text-[#4B584E]">
                  Creates a Smart Pantry receipt QR containing multiple groceries for verification.
                </p>
              </div>

              <button
                type="button"
                onClick={handleGenerateSampleQr}
                className="w-full rounded-lg border border-[#14532D] bg-[#F0F7F2] px-4 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] cursor-pointer"
              >
                Generate New Sample Receipt QR
              </button>

              {sampleQrDataUrl && (() => {
                let sampleBill = '';
                try {
                  sampleBill =
                    (JSON.parse(samplePayloadJson) as { billNumber?: string }).billNumber ?? '';
                } catch {
                  sampleBill = '';
                }
                const alreadyImported = sampleBill ? hasBillNumber(sampleBill) : false;
                return (
                  <div className="flex flex-col items-center rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-4 space-y-3">
                    <img
                      src={sampleQrDataUrl}
                      alt="Generated sample grocery receipt QR code"
                      className="h-44 w-44 rounded-lg border border-[#E3E7E1] bg-white p-2"
                    />
                    {sampleBill && (
                      <div className="text-xs text-[#4B584E]">
                        Bill:{' '}
                        <span className="font-mono font-semibold text-[#141D16]">
                          {sampleBill}
                        </span>
                        {alreadyImported && (
                          <span className="ml-1.5 font-semibold text-amber-700">
                            · Already imported
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <a
                        href={sampleQrDataUrl}
                        download={`smart-pantry-receipt-${sampleBill || 'sample'}.png`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] bg-white px-3 py-1.5 text-xs font-medium text-[#141D16] hover:bg-[#F3F5F2]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download QR PNG
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDecodedCode(samplePayloadJson)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
                      >
                        Decode This QR Now
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="border-t border-[#E3E7E1] pt-3">
              <div className="text-xs font-semibold text-[#141D16]">
                Imported Receipts History ({receipts.length})
              </div>
              <div className="mt-2 max-h-32 overflow-y-auto divide-y divide-[#F3F5F2] text-xs">
                {receipts.length === 0 ? (
                  <p className="py-2 text-[#6A766D]">No receipts imported yet.</p>
                ) : (
                  receipts.map((r) => (
                    <div key={r.receiptId} className="flex items-center justify-between py-1.5">
                      <span className="font-medium text-[#141D16]">
                        {r.storeName} · <span className="font-mono">{r.billNumber}</span>
                      </span>
                      <span className="text-[#6A766D] tabular-nums">
                        {r.currency || settings.currencySymbol}
                        {r.totalAmount.toFixed(2)} · {r.products.length} items
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-6 space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-[#D4DDD1] bg-[#F0F7F2] p-4 text-xs text-[#14532D]">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Line-by-Line Grocery Bill &amp; PDF Extraction:</span>{' '}
              Upload any grocery receipt image (JPG, PNG, WebP) or PDF bill. Gemini extracts every
              line item, unit price, line total, discount, subtotal, final total, store name,
              purchase date, and currency. Expiry dates are never fabricated—every item starts
              pending for you to verify or apply an estimated produce date.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD6C8] bg-[#F8F9F7] px-6 py-12 text-center cursor-pointer hover:border-[#14532D]">
                <FileText className="h-10 w-10 text-[#14532D]" />
                <span className="mt-3 text-sm font-semibold text-[#141D16]">
                  Choose a grocery bill image or PDF (JPG, PNG, WebP, PDF)
                </span>
                <span className="mt-1 text-xs text-[#4B584E]">
                  Max 10 MB. Supports itemized supermarket receipts, invoices, and multi-line bills.
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleBillFileSelect}
                  className="sr-only"
                />
              </label>

              {billFilePreview && (
                <button
                  type="button"
                  onClick={handleExtractWithGemini}
                  disabled={isExtractingBill}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] cursor-pointer disabled:opacity-60"
                >
                  {isExtractingBill ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Extracting Every Product Line with Gemini AI...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Extract Complete Bill with Gemini AI
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-4 flex flex-col items-center justify-center min-h-[240px] gap-3">
              {billFilePreview ? (
                <>
                  {billMimeType === 'application/pdf' ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-[#D4DDD1] bg-white px-6 py-8 text-center">
                      <FileText className="h-10 w-10 text-[#14532D]" />
                      <div className="text-sm font-semibold text-[#141D16]">{billFileName}</div>
                      <div className="text-xs text-[#6A766D] tabular-nums">
                        PDF Grocery Bill · {(billFileSize / 1024).toFixed(0)} KB
                      </div>
                    </div>
                  ) : (
                    <img
                      src={billFilePreview}
                      alt="Uploaded grocery bill preview"
                      className="max-h-72 rounded-lg border border-[#E3E7E1] object-contain"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setBillFilePreview(null);
                      setBillFileName('');
                      setScannerError(null);
                    }}
                    className="text-xs font-medium text-[#4B584E] hover:text-red-700 underline cursor-pointer"
                  >
                    Clear uploaded bill
                  </button>
                </>
              ) : (
                <p className="text-xs text-[#6A766D]">
                  Uploaded grocery bill preview (image or PDF) will appear here.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Editable Review & Confirmation Screen */}
      {parsedReceipt && (
        <div className="rounded-xl border border-[#14532D]/30 bg-white p-5 space-y-5">
          <div className="flex flex-col gap-3 border-b border-[#E3E7E1] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141D16]">
                Review &amp; Edit Extracted Grocery Bill ({parsedReceipt.items.length} items)
              </h2>
              <p className="text-xs text-[#4B584E]">
                Verify store header, quantities, unit/total prices, and add manual or estimated expiry
                dates before saving.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setParsedReceipt((prev) =>
                    prev
                      ? {
                          ...prev,
                          items: [
                            ...prev.items,
                            {
                              id: `draft-manual-${Date.now()}`,
                              productName: '',
                              category: 'Other groceries',
                              quantity: 1,
                              unit: 'pieces',
                              purchaseDate: prev.purchaseDate,
                              expiryDate: null,
                              expiryType: 'none',
                              storageLocation: settings.defaultStorageLocation,
                              uncertain: false,
                              selected: true,
                            },
                          ],
                        }
                      : null
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD1] px-3 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Missed Item
              </button>
              <button
                type="button"
                onClick={() => setParsedReceipt(null)}
                className="rounded-lg border border-[#D4DDD1] px-3.5 py-2 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isImporting}
                className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer disabled:opacity-60"
              >
                {isImporting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm &amp; Save Selected
              </button>
            </div>
          </div>

          {/* Editable Bill Metadata Bar */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-4 sm:grid-cols-4 lg:grid-cols-7 text-xs">
            <div className="col-span-2">
              <label className="block font-semibold text-[#4B584E] mb-1">Store Name</label>
              <input
                type="text"
                value={parsedReceipt.storeName}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev ? { ...prev, storeName: e.target.value } : null
                  )
                }
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-medium"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#4B584E] mb-1">Bill Number</label>
              <input
                type="text"
                value={parsedReceipt.billNumber}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev ? { ...prev, billNumber: e.target.value } : null
                  )
                }
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#4B584E] mb-1">Purchase Date</label>
              <input
                type="date"
                value={parsedReceipt.purchaseDate}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev ? { ...prev, purchaseDate: e.target.value } : null
                  )
                }
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#4B584E] mb-1">Currency</label>
              <input
                type="text"
                maxLength={12}
                value={parsedReceipt.currency ?? ''}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev ? { ...prev, currency: e.target.value } : null
                  )
                }
                placeholder="$, ₹, INR"
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#4B584E] mb-1">Discounts</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={parsedReceipt.discountTotal ?? ''}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev
                      ? {
                          ...prev,
                          discountTotal:
                            e.target.value === '' ? undefined : Number(e.target.value),
                        }
                      : null
                  )
                }
                placeholder="0.00"
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#4B584E] mb-1">Final Bill Total</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={parsedReceipt.finalBillAmount ?? ''}
                onChange={(e) =>
                  setParsedReceipt((prev) =>
                    prev
                      ? {
                          ...prev,
                          finalBillAmount:
                            e.target.value === '' ? undefined : Number(e.target.value),
                        }
                      : null
                  )
                }
                placeholder={String(parsedItemsSum)}
                className="w-full rounded border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Quality / Verification Warning Banner */}
          {parsedReceipt.billQualityWarning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-950">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong>Please verify unclear receipt fields:</strong>{' '}
                {parsedReceipt.billQualityWarning}
              </span>
            </div>
          )}

          {/* Bill Total Reconciliation Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8F9F7] px-3.5 py-2 text-xs text-[#4B584E]">
            <span>
              Selected line items sum:{' '}
              <strong className="font-mono text-[#141D16] tabular-nums">
                {parsedReceipt.currency || settings.currencySymbol}
                {parsedItemsSum.toFixed(2)}
              </strong>
              {parsedReceipt.subtotal !== undefined && (
                <span>
                  {' '}
                  · Extracted Subtotal:{' '}
                  <strong className="font-mono tabular-nums">
                    {parsedReceipt.currency || settings.currencySymbol}
                    {parsedReceipt.subtotal.toFixed(2)}
                  </strong>
                </span>
              )}
            </span>
            {parsedReceipt.finalBillAmount !== undefined &&
              Math.abs(parsedItemsSum - parsedReceipt.finalBillAmount) > 0.5 && (
                <span className="font-medium text-amber-800">
                  Note: Item sum differs slightly from bill total (taxes, rounding, or discount).
                </span>
              )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E7E1] text-[#6A766D]">
                <tr>
                  <th className="py-2 pr-2 font-medium">Save</th>
                  <th className="py-2 pr-2 font-medium">Product Name</th>
                  <th className="py-2 pr-2 font-medium">Category</th>
                  <th className="py-2 pr-2 font-medium">Qty / Unit</th>
                  <th className="py-2 pr-2 font-medium">Unit Price</th>
                  <th className="py-2 pr-2 font-medium">Total Price</th>
                  <th className="py-2 pr-2 font-medium">Storage</th>
                  <th className="py-2 pr-2 font-medium">Expiry Date (Editable)</th>
                  <th className="py-2 pr-2 font-medium">Source</th>
                  <th className="py-2 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7E1]">
                {parsedReceipt.items.map((row) => {
                  const produce = analyzeProduceItem(
                    row.productName,
                    row.category,
                    row.storageLocation,
                    row.purchaseDate
                  );
                  return (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id ? { ...x, selected: e.target.checked } : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="h-4 w-4 accent-[#14532D] mt-1"
                        />
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="text"
                          value={row.productName}
                          placeholder="Product name"
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id ? { ...x, productName: e.target.value } : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="w-40 rounded border border-[#D4DDD1] px-2 py-1 text-xs"
                        />
                        {row.uncertain && (
                          <div className="mt-1 text-[10px] font-medium text-amber-700">
                            Verify{row.notes ? `: ${row.notes}` : ' text'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <select
                          value={row.category}
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? { ...x, category: e.target.value as PantryCategory }
                                        : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="rounded border border-[#D4DDD1] bg-white px-2 py-1 text-xs"
                        >
                          {PANTRY_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              setParsedReceipt((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((x) =>
                                        x.id === row.id
                                          ? { ...x, quantity: Number(e.target.value) || 1 }
                                          : x
                                      ),
                                    }
                                  : null
                              )
                            }
                            className="w-14 rounded border border-[#D4DDD1] px-1.5 py-1 text-xs tabular-nums"
                          />
                          <input
                            type="text"
                            value={row.unit}
                            onChange={(e) =>
                              setParsedReceipt((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((x) =>
                                        x.id === row.id ? { ...x, unit: e.target.value } : x
                                      ),
                                    }
                                  : null
                              )
                            }
                            className="w-16 rounded border border-[#D4DDD1] px-1.5 py-1 text-xs"
                          />
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.unitPrice ?? ''}
                          placeholder="—"
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            unitPrice:
                                              e.target.value === ''
                                                ? undefined
                                                : Number(e.target.value),
                                          }
                                        : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="w-16 rounded border border-[#D4DDD1] px-1.5 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.price ?? ''}
                          placeholder="—"
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            price:
                                              e.target.value === ''
                                                ? undefined
                                                : Number(e.target.value),
                                          }
                                        : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="w-16 rounded border border-[#D4DDD1] px-1.5 py-1 text-xs font-semibold tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <select
                          value={row.storageLocation}
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            storageLocation: e.target.value as StorageLocation,
                                          }
                                        : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="rounded border border-[#D4DDD1] bg-white px-2 py-1 text-xs"
                        >
                          {STORAGE_LOCATIONS.map((loc) => (
                            <option key={loc} value={loc}>
                              {loc}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="date"
                          value={row.expiryDate ?? ''}
                          onChange={(e) =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            expiryDate: e.target.value || null,
                                            expiryType: e.target.value
                                              ? x.expiryType === 'none'
                                                ? 'manufacturer'
                                                : x.expiryType
                                              : 'none',
                                          }
                                        : x
                                    ),
                                  }
                                : null
                            )
                          }
                          className="rounded border border-[#D4DDD1] px-2 py-1 text-xs tabular-nums"
                        />
                        {!row.expiryDate && (
                          <div className="mt-1 text-[10px] font-medium text-amber-800">
                            Expiry date not set
                          </div>
                        )}
                        {produce.isProduce && !row.expiryDate && (
                          <button
                            type="button"
                            onClick={() =>
                              setParsedReceipt((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((x) =>
                                        x.id === row.id
                                          ? {
                                              ...x,
                                              expiryDate: produce.suggestedUseByDate,
                                              expiryType: 'estimated',
                                            }
                                          : x
                                      ),
                                    }
                                  : null
                              )
                            }
                            className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                            title="Estimate only — not a guaranteed food-safety expiry date"
                          >
                            <CalendarPlus className="h-3 w-3" />
                            Apply Estimated Date ({produce.estimatedDays}d)
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 align-top">
                        <select
                          value={row.expiryType}
                          onChange={(e) => {
                            const nextType = e.target.value as ExpiryInfoType;
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((x) =>
                                      x.id === row.id
                                        ? {
                                            ...x,
                                            expiryType: nextType,
                                            expiryDate: nextType === 'none' ? null : x.expiryDate,
                                          }
                                        : x
                                    ),
                                  }
                                : null
                            );
                          }}
                          className="rounded border border-[#D4DDD1] bg-white px-2 py-1 text-xs"
                        >
                          <option value="none">Expiry date not set</option>
                          <option value="manufacturer">Printed</option>
                          <option value="estimated">ESTIMATED</option>
                        </select>
                      </td>
                      <td className="py-2.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() =>
                            setParsedReceipt((prev) =>
                              prev
                                ? { ...prev, items: prev.items.filter((x) => x.id !== row.id) }
                                : null
                            )
                          }
                          aria-label={`Remove ${row.productName}`}
                          className="rounded p-1 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
