import React, { useState, useEffect, useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Cell,
  ReferenceLine,
  LabelList,
  LineChart,
  Line,
} from "recharts";
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Settings,
  Briefcase,
  Clock,
  TrendingUp,
  ShieldAlert,
  Layers,
  Activity,
  DollarSign,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Sliders,
  Repeat,
  X,
  Calculator,
  Percent,
  ChevronDown,
  Calendar,
  Zap,
  LayoutGrid,
  LineChart as IconLineChart,
  Filter,
  Sigma,
} from "lucide-react";

// --- 1. Math Models (Black-Scholes & Black-76) ---

const N = (x) => {
  let a1 = 0.31938153,
    a2 = -0.356563782,
    a3 = 1.781477937,
    a4 = -1.821255978,
    a5 = 1.330274429;
  let p = 0.2316419;
  let k = 1.0 / (1.0 + p * Math.abs(x));
  let w =
    1.0 -
    (1.0 / Math.sqrt(2.0 * Math.PI)) *
      Math.exp((-x * x) / 2.0) *
      (a1 * k +
        a2 * k * k +
        a3 * Math.pow(k, 3) +
        a4 * Math.pow(k, 4) +
        a5 * Math.pow(k, 5));
  if (x < 0.0) return 1.0 - w;
  return w;
};

const n = (x) => {
  return (1.0 / Math.sqrt(2.0 * Math.PI)) * Math.exp(-0.5 * x * x);
};

class PricingModel {
  constructor(S, K, T, r, v, type = "call", model = "bsm") {
    this.S = S;
    this.K = K;
    this.T = T;
    this.r = r;
    this.v = v;
    this.type = type;
    this.model = model;
  }
  get d1() {
    if (this.model === "black76") {
      return (
        (Math.log(this.S / this.K) + this.v * this.v * 0.5 * this.T) /
        (this.v * Math.sqrt(this.T))
      );
    }
    return (
      (Math.log(this.S / this.K) +
        (this.r + (this.v * this.v) / 2.0) * this.T) /
      (this.v * Math.sqrt(this.T))
    );
  }
  get d2() {
    return this.d1 - this.v * Math.sqrt(this.T);
  }
  get price() {
    if (this.T <= 0)
      return this.type === "call"
        ? Math.max(0, this.S - this.K)
        : Math.max(0, this.K - this.S);
    const disc = Math.exp(-this.r * this.T);
    if (this.model === "black76") {
      return this.type === "call"
        ? disc * (this.S * N(this.d1) - this.K * N(this.d2))
        : disc * (this.K * N(-this.d2) - this.S * N(-this.d1));
    }
    return this.type === "call"
      ? this.S * N(this.d1) - this.K * disc * N(this.d2)
      : this.K * disc * N(-this.d2) - this.S * N(-this.d1);
  }
  get delta() {
    if (this.T <= 0)
      return this.type === "call"
        ? this.S > this.K
          ? 1
          : 0
        : this.S < this.K
        ? -1
        : 0;
    const disc = Math.exp(-this.r * this.T);
    if (this.model === "black76")
      return this.type === "call" ? disc * N(this.d1) : disc * (N(this.d1) - 1);
    return this.type === "call" ? N(this.d1) : N(this.d1) - 1;
  }
  get gamma() {
    if (this.T <= 0) return 0;
    const baseGamma = n(this.d1) / (this.S * this.v * Math.sqrt(this.T));
    return this.model === "black76"
      ? Math.exp(-this.r * this.T) * baseGamma
      : baseGamma;
  }
  get vega() {
    if (this.T <= 0) return 0;
    const baseVega = this.S * Math.sqrt(this.T) * n(this.d1);
    return (
      (this.model === "black76"
        ? Math.exp(-this.r * this.T) * baseVega
        : baseVega) / 100
    );
  }
  get theta() {
    if (this.T <= 0) return 0;
    const disc = Math.exp(-this.r * this.T);
    if (this.model === "black76") {
      const term1 =
        -(this.S * this.v * n(this.d1) * disc) / (2 * Math.sqrt(this.T));
      return (
        (this.type === "call"
          ? term1 +
            this.r * this.K * disc * N(this.d2) -
            this.r * this.S * disc * N(this.d1)
          : term1 -
            this.r * this.K * disc * N(-this.d2) +
            this.r * this.S * disc * N(-this.d1)) / 242
      );
    }
    let t1 = -(this.S * n(this.d1) * this.v) / (2 * Math.sqrt(this.T));
    let t2 = this.r * this.K * disc * N(this.d2);
    return (
      (this.type === "call"
        ? t1 - t2
        : t1 + this.r * this.K * disc * N(-this.d2)) / 242
    );
  }
}

const calculateIV = (price, S, K, T, r, type, model) => {
  let v = 0.3;
  for (let i = 0; i < 20; i++) {
    const bs = new PricingModel(S, K, T, r, v, type, model);
    const priceDiff = bs.price - price;
    const vega = bs.vega * 100;
    if (Math.abs(priceDiff) < 1e-4) return v;
    if (Math.abs(vega) < 1e-6) break;
    v = v - priceDiff / vega;
  }
  return Math.max(0.01, v);
};

const calculateMargin = (S, K, Price, Multiplier, Size, Ratio, type) => {
  if (Size > 0) return 0;
  const absSize = Math.abs(Size);
  const premium = Price * Multiplier * absSize;
  const futuresMargin = S * Multiplier * Ratio * absSize;
  let otmAmount = type === "call" ? Math.max(K - S, 0) : Math.max(S - K, 0);
  otmAmount *= Multiplier * absSize;
  return (
    premium + Math.max(futuresMargin - 0.5 * otmAmount, 0.5 * futuresMargin)
  );
};

const TOTAL_MINS = 555;
const getTradingMinutesElapsed = (ts) => {
  const date = new Date(ts);
  const hour = date.getHours();
  const minute = date.getMinutes();
  if (hour < 9) return 0;
  return Math.min((hour - 9) * 60 + minute, TOTAL_MINS);
};

// --- Helpers for parsing instrument code ---
const parseInstrument = (id) => {
  const idStr = String(id || "");
  const productMatch = idStr.match(/^([a-zA-Z]+)/);
  const product = productMatch ? productMatch[1] : "Unknown";

  let exchange = "Unknown";
  const p = product.toLowerCase();
  if (["ag", "au", "rb", "hc", "cu", "al"].includes(p)) exchange = "SHFE";
  else if (["m", "y", "p", "i", "j", "jm"].includes(p)) exchange = "DCE";
  else if (["sr", "cf", "ta", "ma"].includes(p)) exchange = "ZCE";
  else if (["io", "mo"].includes(p)) exchange = "CFFEX";
  else exchange = "OTHER";

  const underlyingMatch = idStr.match(/^([a-zA-Z]+\d+)/);
  const underlying = underlyingMatch ? underlyingMatch[1] : idStr;

  return { product, exchange, underlying };
};

const generateMarketData = (modelType = "bsm", r = 0.02) => {
  const data = [];
  const baseTime = new Date("2025-11-10T09:00:00").getTime();
  const N_SIZE = 150;
  let S = 11470;
  let ivBase = 0.25;
  const refData = {
    S_prev: 11409,
    ag2601C12400: { O_prev: 148.5, K: 12400, type: "call" },
    ag2601P11000: { O_prev: 180.0, K: 11000, type: "put" },
    ag2602C13000: { O_prev: 120.0, K: 13000, type: "call" },
  };
  const T_years = 60 / 365;
  const greeksPrev = {};
  Object.keys(refData).forEach((key) => {
    if (key === "S_prev") return;
    const conf = refData[key];
    const iv = calculateIV(
      conf.O_prev,
      refData.S_prev,
      conf.K,
      T_years,
      r,
      conf.type,
      modelType
    );
    const bs = new PricingModel(
      refData.S_prev,
      conf.K,
      T_years,
      r,
      iv,
      conf.type,
      modelType
    );
    greeksPrev[key] = {
      delta: bs.delta,
      gamma: bs.gamma,
      theta: bs.theta,
      vega: bs.vega,
      iv: iv,
    };
  });

  for (let i = 0; i < N_SIZE; i++) {
    const timestamp = baseTime + i * 30000;
    S += (Math.random() - 0.45) * 6;
    const currentIV = ivBase + Math.sin(i / 15) * 0.02;
    const snapshot = {
      timestamp,
      timeStr: new Date(timestamp).toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      S_curr: S,
      S_prev: refData.S_prev,
      instruments: {},
    };
    Object.keys(refData).forEach((key) => {
      if (key === "S_prev") return;
      const conf = refData[key];
      const bs = new PricingModel(
        S,
        conf.K,
        T_years,
        r,
        currentIV,
        conf.type,
        modelType
      );
      const price = bs.price + (Math.random() - 0.5);
      snapshot.instruments[key] = {
        O_curr: price,
        O_prev: conf.O_prev,
        K: conf.K,
        T: T_years,
        r: r,
        type: conf.type,
        IV_curr: currentIV,
        IV_prev: greeksPrev[key].iv,
        greeksPrev: greeksPrev[key],
      };
    });
    data.push(snapshot);
  }
  return data;
};

// --- Custom Color Scale Helper ---
const CUSTOM_COLOR_SCALE = [
  { t: 0.0, color: "#fee090" }, // Yellow (Low/Negative)
  { t: 0.2, color: "#ffffbf" },
  { t: 0.4, color: "#e0f3f8" },
  { t: 0.6, color: "#abd9e9" },
  { t: 0.8, color: "#74add1" },
  { t: 1.0, color: "#4575b4" }, // Blue (High/Positive)
];

const hex2rgb = (hex) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
};

const interpolateColor = (t) => {
  t = Math.max(0, Math.min(1, t)); // clamp 0-1

  let lower = CUSTOM_COLOR_SCALE[0];
  let upper = CUSTOM_COLOR_SCALE[CUSTOM_COLOR_SCALE.length - 1];

  for (let i = 0; i < CUSTOM_COLOR_SCALE.length - 1; i++) {
    if (t >= CUSTOM_COLOR_SCALE[i].t && t <= CUSTOM_COLOR_SCALE[i + 1].t) {
      lower = CUSTOM_COLOR_SCALE[i];
      upper = CUSTOM_COLOR_SCALE[i + 1];
      break;
    }
  }

  const range = upper.t - lower.t;
  const rangeT = (t - lower.t) / range;

  const rgb1 = hex2rgb(lower.color);
  const rgb2 = hex2rgb(upper.color);

  const r = Math.round(rgb1[0] + (rgb2[0] - rgb1[0]) * rangeT);
  const g = Math.round(rgb1[1] + (rgb2[1] - rgb1[1]) * rangeT);
  const b = Math.round(rgb1[2] + (rgb2[2] - rgb1[2]) * rangeT);

  return {
    rgbStr: `rgb(${r}, ${g}, ${b})`,
    // Standard relative luminance formula for text contrast
    luminance: (0.299 * r + 0.587 * g + 0.114 * b) / 255,
  };
};

// Helper for PnL Red-Green smooth interpolation
const interpolatePnLColor = (ratio, isProfit) => {
  // 0 ratio -> White (255, 255, 255)
  // 1 ratio -> Red (220, 38, 38) or Green (5, 150, 105)
  // We want a non-linear interpolation to make small values more visible, maybe sqrt
  const strength = Math.sqrt(ratio);

  let r, g, b;
  if (isProfit) {
    // Red Target: 220, 38, 38
    r = Math.round(255 + (220 - 255) * strength);
    g = Math.round(255 + (38 - 255) * strength);
    b = Math.round(255 + (38 - 255) * strength);
  } else {
    // Green Target: 16, 185, 129 (Emerald 500)
    r = Math.round(255 + (16 - 255) * strength);
    g = Math.round(255 + (185 - 255) * strength);
    b = Math.round(255 + (129 - 255) * strength);
  }
  return `rgb(${r}, ${g}, ${b})`;
};

const getHeatmapStyle = (value, min, max, metric) => {
  // 1. PnL: Red/Green Diverging (Unified Black Text)
  if (metric === "pnl") {
    const absMax = Math.max(Math.abs(min), Math.abs(max));
    const safeMax = absMax === 0 ? 1 : absMax;
    const ratio = Math.min(Math.abs(value) / safeMax, 1);

    const bgColor = interpolatePnLColor(ratio, value >= 0);

    return {
      backgroundColor: bgColor,
      color: "#1e293b", // Unified dark text
    };
  }

  // 2. Risk: Yellow (High Risk) -> Blue (Low Risk)
  let t = 0.5;
  if (metric === "risk") {
    const ceiling = 1.5;
    const ratio = Math.min(Math.max(value, 0) / ceiling, 1);
    t = 1 - ratio;
  } else {
    // Greeks: Min -> Yellow (0), Max -> Blue (1)
    if (Math.abs(max - min) < 1e-9) {
      t = 0.5;
    } else {
      t = (value - min) / (max - min);
    }
  }

  const { rgbStr } = interpolateColor(t);

  return {
    backgroundColor: rgbStr,
    color: "#1e293b", // Unified dark text
  };
};

// --- 4. Main Component ---

const App = () => {
  // Tailwind Injection
  useEffect(() => {
    if (!document.querySelector('script[src*="tailwindcss"]')) {
      const script = document.createElement("script");
      script.src = "https://cdn.tailwindcss.com";
      script.async = true;
      document.head.appendChild(script);
    }
  }, []);

  // --- State ---
  const [marketData, setMarketData] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);

  const [activeAccountId, setActiveAccountId] = useState("acc1");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStressSettingsOpen, setIsStressSettingsOpen] = useState(false);

  // Filters State
  const [filterExchange, setFilterExchange] = useState("all");
  const [filterProduct, setFilterProduct] = useState("all");
  const [filterUnderlying, setFilterUnderlying] = useState("all");

  // Tab State
  const [activeStressTab, setActiveStressTab] = useState("chart"); // 'chart' | 'matrix'
  const [groupMode, setGroupMode] = useState("none");

  // Settings
  const [stressMetric, setStressMetric] = useState("risk");
  const [pnlUnit, setPnlUnit] = useState("k");
  const [pricingModel, setPricingModel] = useState("bsm");
  const [riskFreeRate, setRiskFreeRate] = useState(0.02);
  const [chartVolOffset, setChartVolOffset] = useState(0);
  const [chartDaysOffset, setChartDaysOffset] = useState(0);

  // Stress Params
  const [stressSpotRange, setStressSpotRange] = useState(6);
  const [stressSpotStep, setStressSpotStep] = useState(2);
  const [stressVolRange, setStressVolRange] = useState(15);
  const [stressVolStep, setStressVolStep] = useState(5);

  const [accounts, setAccounts] = useState([
    {
      id: "acc1",
      name: "账户1",
      capital: 1000000,
      marginRatio: 0.12,
      brokerMarginFactor: 1.2,
      positions: [
        {
          id: "ag2601C12400",
          size: 10,
          multiplier: 15,
          alias: "白银2601购12400",
        },
        {
          id: "ag2601P11000",
          size: -10,
          multiplier: 15,
          alias: "白银2601沽11000",
        },
      ],
    },
    {
      id: "acc2",
      name: "账户2",
      capital: 500000,
      marginRatio: 0.15,
      brokerMarginFactor: 1.1,
      positions: [
        {
          id: "m2509C3000",
          size: 20,
          multiplier: 10,
          alias: "豆粕2509购3000",
        },
        {
          id: "ag2601C12400",
          size: -5,
          multiplier: 15,
          alias: "白银2601购12400 (Short)",
        },
      ],
    },
  ]);

  // Derive active account
  const currentAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) || accounts[0],
    [accounts, activeAccountId]
  );

  // Derive unique Filter Options based on current account's positions
  const filterOptions = useMemo(() => {
    const exs = new Set();
    const prods = new Set();
    const unds = new Set();

    currentAccount.positions.forEach((p) => {
      const { exchange, product, underlying } = parseInstrument(p.id);
      exs.add(exchange);
      prods.add(product);
      unds.add(underlying);
    });

    return {
      exchanges: Array.from(exs).sort(),
      products: Array.from(prods).sort(),
      underlyings: Array.from(unds).sort(),
    };
  }, [currentAccount]);

  // Reset filters when account changes
  useEffect(() => {
    setFilterExchange("all");
    setFilterProduct("all");
    setFilterUnderlying("all");
  }, [activeAccountId]);

  // Init Data & Watchers
  useEffect(() => {
    setMarketData(generateMarketData(pricingModel, riskFreeRate));
    setCurrentIndex(0);
    setIsPlaying(false);
  }, [pricingModel, riskFreeRate]);

  // Playback Loop
  useEffect(() => {
    let interval;
    if (isPlaying) {
      interval = setInterval(() => {
        setCurrentIndex((prev) => {
          if (prev >= marketData.length - 1) {
            if (isLooping) return 0;
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 100);
    }
    return () => clearInterval(interval);
  }, [isPlaying, marketData.length, isLooping]);

  // --- Calculation ---
  const analysisResult = useMemo(() => {
    if (!marketData[currentIndex] || !currentAccount)
      return {
        rows: [],
        displayRows: [],
        total: {},
        summaryRow: null,
        timestamp: "--:--",
      };

    const snapshot = marketData[currentIndex];
    const { S_curr, timestamp } = snapshot;
    const timeRatio = getTradingMinutesElapsed(timestamp) / TOTAL_MINS;
    const remainingRatio = Math.max(0, 1 - timeRatio);

    let total = {
      actualPnL: 0,
      deltaPnL: 0,
      gammaPnL: 0,
      vegaPnL: 0,
      thetaPnL: 0,
      unexplained: 0,
      currentMargin: 0,
    };

    // 1. Calculate all rows first
    const allRows = currentAccount.positions
      .map((pos) => {
        let inst = snapshot.instruments[pos.id];

        if (!inst) {
          const match = (pos.id || "").match(/([CP])(\d+)/i);
          const type = match && match[1].toUpperCase() === "P" ? "put" : "call";
          const K = match ? parseInt(match[2]) : Math.round(snapshot.S_curr);
          const T_years = 60 / 365;
          const r = riskFreeRate;
          const iv = 0.25;

          const bsCurr = new PricingModel(
            S_curr,
            K,
            T_years,
            r,
            iv,
            type,
            pricingModel
          );
          const O_curr = bsCurr.price;
          const bsPrev = new PricingModel(
            snapshot.S_prev,
            K,
            T_years,
            r,
            iv,
            type,
            pricingModel
          );
          const O_prev = bsPrev.price;

          inst = {
            O_curr,
            O_prev,
            K,
            T: T_years,
            r,
            type,
            IV_curr: iv,
            IV_prev: iv,
            greeksPrev: {
              delta: bsPrev.delta,
              gamma: bsPrev.gamma,
              theta: bsPrev.theta,
              vega: bsPrev.vega,
              iv,
            },
          };
        }

        const { O_curr, O_prev, greeksPrev, IV_curr, IV_prev, K, type } = inst;
        const N = pos.size;
        const M = pos.multiplier;

        const { exchange, product, underlying } = parseInstrument(pos.id);

        const actualPnL = (O_curr - O_prev) * M * N;

        const T_prev = inst.T || 60 / 365;
        const r_calc = inst.r || riskFreeRate;
        const bs_base = new PricingModel(
          snapshot.S_prev,
          K,
          T_prev,
          r_calc,
          IV_prev,
          type,
          pricingModel
        );
        const P_base = bs_base.price;
        const bs_spot = new PricingModel(
          S_curr,
          K,
          T_prev,
          r_calc,
          IV_prev,
          type,
          pricingModel
        );
        const P_spot = bs_spot.price;
        const spotEffect = (P_spot - P_base) * M * N;
        const deltaPnL = greeksPrev.delta * (S_curr - snapshot.S_prev) * M * N;
        const gammaPnL = spotEffect - deltaPnL;
        const bs_spot_vol = new PricingModel(
          S_curr,
          K,
          T_prev,
          r_calc,
          IV_curr,
          type,
          pricingModel
        );
        const P_spot_vol = bs_spot_vol.price;
        const vegaPnL = (P_spot_vol - P_spot) * M * N;
        const dt = timeRatio * (1 / 365);
        const T_curr = Math.max(0, T_prev - dt);
        const bs_final = new PricingModel(
          S_curr,
          K,
          T_curr,
          r_calc,
          IV_curr,
          type,
          pricingModel
        );
        const P_final = bs_final.price;
        const thetaPnL = (P_final - P_spot_vol) * M * N;
        const theoreticalTotalPnL = (P_final - P_base) * M * N;
        const unexplained = actualPnL - theoreticalTotalPnL;
        const margin = calculateMargin(
          S_curr,
          K,
          O_curr,
          M,
          N,
          currentAccount.marginRatio,
          type
        );

        // Update Account Total
        total.actualPnL += actualPnL;
        total.deltaPnL += deltaPnL;
        total.gammaPnL += gammaPnL;
        total.vegaPnL += vegaPnL;
        total.thetaPnL += thetaPnL;
        total.unexplained += unexplained;
        total.currentMargin += margin;

        return {
          ...pos,
          O_curr,
          S_curr,
          actualPnL,
          deltaPnL,
          gammaPnL,
          vegaPnL,
          thetaPnL,
          unexplained,
          margin,
          remainingDays: remainingRatio.toFixed(3),
          K,
          type,
          IV_curr,
          T_years: T_prev,
          exchange,
          product,
          underlying,
          deltaCash: greeksPrev.delta * S_curr * M * N,
          gammaCash:
            0.5 * greeksPrev.gamma * Math.pow(S_curr * 0.01, 2) * M * N,
          vegaCash: greeksPrev.vega * M * N,
          thetaCash: bs_base.theta * M * N,
        };
      })
      .filter(Boolean);

    const dynamicEquity = currentAccount.capital + total.actualPnL;
    const riskDegree =
      dynamicEquity > 0 ? total.currentMargin / dynamicEquity : 9.99;

    // 2. Apply Filters
    const filteredRows = allRows.filter((r) => {
      if (filterExchange !== "all" && r.exchange !== filterExchange)
        return false;
      if (filterProduct !== "all" && r.product !== filterProduct) return false;
      if (filterUnderlying !== "all" && r.underlying !== filterUnderlying)
        return false;
      return true;
    });

    // 3. Calculate Summary for Filtered View
    const summaryRow = filteredRows.reduce(
      (acc, r) => ({
        margin: acc.margin + r.margin,
        actualPnL: acc.actualPnL + r.actualPnL,
        deltaPnL: acc.deltaPnL + r.deltaPnL,
        gammaPnL: acc.gammaPnL + r.gammaPnL,
        vegaPnL: acc.vegaPnL + r.vegaPnL,
        thetaPnL: acc.thetaPnL + r.thetaPnL,
        deltaCash: acc.deltaCash + r.deltaCash,
        gammaCash: acc.gammaCash + r.gammaCash,
        vegaCash: acc.vegaCash + r.vegaCash,
        thetaCash: acc.thetaCash + r.thetaCash,
      }),
      {
        margin: 0,
        actualPnL: 0,
        deltaPnL: 0,
        gammaPnL: 0,
        vegaPnL: 0,
        thetaPnL: 0,
        deltaCash: 0,
        gammaCash: 0,
        vegaCash: 0,
        thetaCash: 0,
      }
    );

    return {
      rows: allRows, // Used for global calcs if needed
      displayRows: filteredRows, // Used for table display
      summaryRow,
      total: { ...total, dynamicEquity, riskDegree },
      timestamp: snapshot.timeStr,
      S_curr,
    };
  }, [
    marketData,
    currentIndex,
    currentAccount,
    pricingModel,
    riskFreeRate,
    filterExchange,
    filterProduct,
    filterUnderlying,
  ]);

  // --- Chart Data ---
  const waterfallData = useMemo(() => {
    const t = analysisResult.total;
    if (t.actualPnL === undefined) return [];
    return [
      { name: "Delta", value: t.deltaPnL, fill: "#3b82f6" },
      { name: "Gamma", value: t.gammaPnL, fill: "#8b5cf6" },
      { name: "Vega", value: t.vegaPnL, fill: "#f59e0b" },
      { name: "Theta", value: t.thetaPnL, fill: "#6366f1" },
      { name: "Unexp", value: t.unexplained, fill: "#94a3b8" },
      {
        name: "Total",
        value: t.actualPnL,
        isTotal: true,
        fill: t.actualPnL >= 0 ? "#ef4444" : "#10b981",
      },
    ];
  }, [analysisResult]);

  const pnlChartData = useMemo(() => {
    if (!analysisResult.displayRows || !analysisResult.displayRows.length)
      return [];

    const rangePct = 0.15;
    const points = 30;
    const step = (rangePct * 2) / points;
    const data = [];

    // Use displayRows to reflect filtered view in PnL Chart?
    // Usually chart reflects what's in the table.
    for (let i = 0; i <= points; i++) {
      const pctChange = -rangePct + i * step;
      let matPnL = 0;
      let currPnL = 0;

      analysisResult.displayRows.forEach((pos) => {
        const simS = pos.S_curr * (1 + pctChange);
        const intrinsic =
          pos.type === "call"
            ? Math.max(0, simS - pos.K)
            : Math.max(0, pos.K - simS);
        matPnL += (intrinsic - pos.O_curr) * pos.size * pos.multiplier;

        const T_new = Math.max(0, pos.T_years - chartDaysOffset / 365);
        const V_new = Math.max(0.001, pos.IV_curr + chartVolOffset);
        const bs = new PricingModel(
          simS,
          pos.K,
          T_new,
          riskFreeRate,
          V_new,
          pos.type,
          pricingModel
        );
        currPnL += (bs.price - pos.O_curr) * pos.size * pos.multiplier;
      });

      data.push({
        name: (pctChange * 100).toFixed(1) + "%",
        current: currPnL,
        maturity: matPnL,
      });
    }
    return data;
  }, [
    analysisResult,
    chartDaysOffset,
    chartVolOffset,
    riskFreeRate,
    pricingModel,
  ]);

  // --- Stress Data (Filtered) ---
  const stressResult = useMemo(() => {
    if (!analysisResult.displayRows || !analysisResult.displayRows.length)
      return null;
    // Use displayRows for stress test to match table view
    const targetRows = analysisResult.displayRows;
    const { total } = analysisResult;

    const sRange = Math.abs(stressSpotRange);
    const sStep = Math.abs(stressSpotStep);
    let spotShocks = [];
    for (let s = -sRange; s <= sRange; s += sStep) spotShocks.push(s / 100);
    spotShocks = [...new Set(spotShocks)].sort((a, b) => a - b);

    const vRange = Math.abs(stressVolRange);
    const vStep = Math.abs(stressVolStep);
    let volShocks = [];
    for (let v = -vRange; v <= vRange; v += vStep) volShocks.push(v / 100);
    volShocks = [...new Set(volShocks)].sort((a, b) => a - b);

    let metricMin = Infinity;
    let metricMax = -Infinity;

    const tempMatrix = volShocks.map((vShock) => {
      return spotShocks.map((sShock) => {
        let pnl = 0;
        let margin = 0;
        let deltaCash = 0;
        let gammaCash = 0;
        let vegaCash = 0;
        let thetaCash = 0;

        targetRows.forEach((pos) => {
          const simS = pos.S_curr * (1 + sShock);
          const simV = pos.IV_curr * (1 + vShock);
          const bs = new PricingModel(
            simS,
            pos.K,
            pos.T_years,
            riskFreeRate,
            simV,
            pos.type,
            pricingModel
          );

          pnl += (bs.price - pos.O_curr) * pos.size * pos.multiplier;
          const m = calculateMargin(
            simS,
            pos.K,
            bs.price,
            pos.multiplier,
            pos.size,
            currentAccount.marginRatio,
            pos.type
          );
          margin += m * (currentAccount.brokerMarginFactor || 1);

          deltaCash += bs.delta * simS * pos.multiplier * pos.size;
          gammaCash +=
            0.5 *
            bs.gamma *
            Math.pow(simS * 0.01, 2) *
            pos.multiplier *
            pos.size *
            100;
          vegaCash += bs.vega * pos.multiplier * pos.size;
          thetaCash += bs.theta * pos.multiplier * pos.size;
        });

        // Risk calculation is a bit complex for partial view.
        // We use Global Equity for denominator? Or just show PnL?
        // Risk usually relates to total account equity.
        // For a filtered view, "Risk" (Margin/Equity) might be misleading if Equity is global.
        // But let's calculate it using global equity + partial PnL impact.
        const eq = total.dynamicEquity + pnl;
        const risk = eq > 0 ? margin / eq : 9.99;

        const cell = {
          sChange: sShock,
          pnlChange: pnl,
          risk,
          deltaCash,
          gammaCash,
          vegaCash,
          thetaCash,
        };

        let val = 0;
        if (stressMetric === "pnl") val = pnl;
        else if (stressMetric === "risk") val = risk;
        else if (stressMetric === "delta") val = deltaCash;
        else if (stressMetric === "gamma") val = gammaCash;
        else if (stressMetric === "vega") val = vegaCash;
        else if (stressMetric === "theta") val = thetaCash;

        metricMin = Math.min(metricMin, val);
        metricMax = Math.max(metricMax, val);

        return cell;
      });
    });

    const matrix = volShocks
      .map((vShock, vIdx) => {
        return {
          volChange: vShock,
          row: tempMatrix[vIdx],
          metricMin,
          metricMax,
        };
      })
      .reverse();
    return { matrix, spotShocks, metricMin, metricMax };
  }, [
    analysisResult,
    stressSpotRange,
    stressSpotStep,
    stressVolRange,
    stressVolStep,
    currentAccount,
    pricingModel,
    riskFreeRate,
    stressMetric,
  ]);

  // Handlers
  const handleAddAccount = () => {
    const newId = `acc${Date.now()}`;
    setAccounts([
      ...accounts,
      {
        id: newId,
        name: `账户${accounts.length + 1}`,
        capital: 1000000,
        marginRatio: 0.12,
        brokerMarginFactor: 1.0,
        positions: [],
      },
    ]);
    setActiveAccountId(newId);
  };
  const handleDeleteAccount = (id) => {
    if (accounts.length <= 1) return;
    setAccounts(accounts.filter((a) => a.id !== id));
    if (activeAccountId === id) setActiveAccountId(accounts[0].id);
  };
  const handleUpdateAccount = (id, f, v) =>
    setAccounts(accounts.map((a) => (a.id === id ? { ...a, [f]: v } : a)));
  const handleAddPosition = () =>
    handleUpdateAccount(activeAccountId, "positions", [
      ...currentAccount.positions,
      { id: "ag2601C12400", size: 1, multiplier: 15, alias: "新合约" },
    ]);
  const handleRemovePosition = (idx) => {
    const p = [...currentAccount.positions];
    p.splice(idx, 1);
    handleUpdateAccount(activeAccountId, "positions", p);
  };
  const handleUpdatePosition = (idx, f, v) => {
    const p = [...currentAccount.positions];
    p[idx] = { ...p[idx], [f]: v };
    handleUpdateAccount(activeAccountId, "positions", p);
  };

  const fmtPnL = (val) =>
    (val > 0 ? "+" : "") +
    val?.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const getPnLColor = (val) => (val >= 0 ? "text-red-600" : "text-emerald-600");

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-800 font-sans overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-4 py-2 flex justify-between items-center z-20 shrink-0 h-14 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 text-white p-1.5 rounded-lg shadow-sm">
              <Activity size={18} />
            </div>
            <span className="font-bold text-slate-800 tracking-tight text-lg">
              期权持仓分析{" "}
              <span className="text-indigo-600 opacity-60 text-sm font-normal">
                OptionAnalytics
              </span>
            </span>
          </div>
          <div className="h-6 w-px bg-slate-200 mx-2"></div>
          {/* Global Account Info - Read Only here, selection moved to filter bar */}
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700 bg-slate-50 px-3 py-1.5 rounded-md border border-slate-200">
            <Wallet size={14} className="text-indigo-600" />
            {currentAccount.name}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center bg-slate-100 rounded-md border border-slate-200 p-0.5">
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className={`p-1.5 rounded transition-all ${
                isPlaying
                  ? "bg-white shadow text-indigo-600"
                  : "hover:bg-slate-200 text-slate-500"
              }`}
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              onClick={() => {
                setIsPlaying(false);
                setCurrentIndex(0);
              }}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-500"
            >
              <RotateCcw size={14} />
            </button>
            <button
              onClick={() => setIsLooping(!isLooping)}
              className={`p-1.5 rounded transition-all flex items-center gap-1 ${
                isLooping
                  ? "bg-indigo-100 text-indigo-700 shadow-inner"
                  : "hover:bg-slate-200 text-slate-400 hover:text-slate-600"
              }`}
            >
              <Repeat size={14} />
            </button>
            <div className="w-px h-4 bg-slate-300 mx-1"></div>
            <input
              type="range"
              min="0"
              max={Math.max(0, marketData.length - 1)}
              value={currentIndex}
              onChange={(e) => {
                setIsPlaying(false);
                setCurrentIndex(Number(e.target.value));
              }}
              className="w-24 h-1.5 bg-slate-300 rounded-lg cursor-pointer mx-2 accent-indigo-600"
            />
            <div className="pr-3 pl-2 border-l border-slate-300 text-xs font-mono text-slate-600 flex items-center gap-1.5">
              <Clock size={12} className="text-slate-400" />{" "}
              {analysisResult.timestamp}
            </div>
          </div>
          <button
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className={`p-2 rounded-md transition-all ${
              isSettingsOpen
                ? "bg-indigo-100 text-indigo-700"
                : "hover:bg-slate-100 text-slate-500"
            }`}
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-slate-300">
        {/* Settings Panel (Keep existing) */}
        {isSettingsOpen && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden mb-4">
            {/* ... existing settings code ... */}
            <div className="bg-slate-50 p-4 border-b border-slate-200 flex flex-wrap gap-6 items-end">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  账户名称
                </label>
                <input
                  type="text"
                  value={currentAccount.name}
                  onChange={(e) =>
                    handleUpdateAccount(activeAccountId, "name", e.target.value)
                  }
                  className="bg-white border border-slate-300 rounded px-3 py-1.5 text-sm w-48 outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  初始资金
                </label>
                <input
                  type="number"
                  value={currentAccount.capital}
                  onChange={(e) =>
                    handleUpdateAccount(
                      activeAccountId,
                      "capital",
                      Number(e.target.value)
                    )
                  }
                  className="bg-white border border-slate-300 rounded px-3 py-1.5 text-sm w-36 outline-none font-mono text-right"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  保证金率
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={currentAccount.marginRatio}
                  onChange={(e) =>
                    handleUpdateAccount(
                      activeAccountId,
                      "marginRatio",
                      Number(e.target.value)
                    )
                  }
                  className="bg-white border border-slate-300 rounded px-3 py-1.5 text-sm w-24 outline-none font-mono text-right"
                />
              </div>
              <div className="flex flex-col gap-1.5 border-l border-slate-200 pl-4 ml-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] uppercase font-bold text-indigo-600 tracking-wider flex items-center gap-1">
                    <Calculator size={10} /> 定价模型
                  </label>
                </div>
                <div className="flex bg-slate-100 p-0.5 rounded border border-slate-200">
                  <button
                    onClick={() => setPricingModel("bsm")}
                    className={`px-3 py-1 text-xs rounded transition-all flex-1 ${
                      pricingModel === "bsm"
                        ? "bg-white text-indigo-700 shadow-sm font-medium"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    BSM
                  </button>
                  <button
                    onClick={() => setPricingModel("black76")}
                    className={`px-3 py-1 text-xs rounded transition-all flex-1 ${
                      pricingModel === "black76"
                        ? "bg-white text-indigo-700 shadow-sm font-medium"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Black-76
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5 border-l border-slate-200 pl-4 ml-2">
                <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider flex items-center gap-1">
                  <Percent size={10} /> 无风险利率
                </label>
                <div className="flex items-center bg-white border border-slate-300 rounded px-2 py-1 w-24">
                  <input
                    type="number"
                    step="0.005"
                    value={riskFreeRate}
                    onChange={(e) => setRiskFreeRate(Number(e.target.value))}
                    className="w-full text-sm text-right outline-none text-slate-700 font-mono"
                  />
                </div>
              </div>
              <div className="flex-1"></div>
              <div className="flex gap-2">
                <button
                  onClick={handleAddAccount}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-medium"
                >
                  <Plus size={14} /> 新增账户
                </button>
                <button
                  onClick={() => handleDeleteAccount(activeAccountId)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 rounded text-xs font-medium"
                >
                  <Trash2 size={14} /> 删除
                </button>
              </div>
            </div>
            <div className="p-4">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                  <Briefcase size={16} className="text-indigo-600" /> 持仓配置
                </h3>
                <button
                  onClick={handleAddPosition}
                  className="text-xs flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-600 px-3 py-1.5 rounded border border-slate-200 shadow-sm"
                >
                  <Plus size={14} /> 添加合约
                </button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-2">
                {currentAccount.positions.map((pos, idx) => (
                  <div
                    key={idx}
                    className="flex gap-2 items-center text-sm group"
                  >
                    <input
                      type="text"
                      value={pos.id}
                      onChange={(e) =>
                        handleUpdatePosition(idx, "id", e.target.value)
                      }
                      className="w-32 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 font-mono"
                      placeholder="合约代码"
                    />
                    <input
                      type="number"
                      value={pos.size}
                      onChange={(e) =>
                        handleUpdatePosition(
                          idx,
                          "size",
                          Number(e.target.value)
                        )
                      }
                      className="w-24 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                      placeholder="手数"
                    />
                    <input
                      type="number"
                      value={pos.multiplier}
                      onChange={(e) =>
                        handleUpdatePosition(
                          idx,
                          "multiplier",
                          Number(e.target.value)
                        )
                      }
                      className="w-24 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 font-mono text-right"
                      placeholder="乘数"
                    />
                    <input
                      type="text"
                      value={pos.alias}
                      onChange={(e) =>
                        handleUpdatePosition(idx, "alias", e.target.value)
                      }
                      className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 outline-none"
                      placeholder="备注"
                    />
                    <button
                      onClick={() => handleRemovePosition(idx)}
                      className="text-slate-400 hover:text-rose-500 p-1.5"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-12 gap-4 md:h-[280px] h-auto mb-6">
          <div className="col-span-12 md:col-span-5 flex flex-col gap-4">
            <div className="flex-1 bg-white rounded-xl border border-slate-200 p-5 flex justify-between items-center relative overflow-hidden shadow-sm group">
              <div className="absolute top-0 right-0 p-2 opacity-[0.03] text-indigo-600">
                <DollarSign size={80} />
              </div>
              <div>
                <div className="text-slate-500 text-xs font-medium uppercase tracking-wider mb-1">
                  动态权益 (Dynamic Equity)
                </div>
                <div className="text-3xl font-bold font-mono text-slate-900 tracking-tight">
                  {analysisResult.total.dynamicEquity?.toLocaleString()}{" "}
                  <span className="text-sm font-normal text-slate-400">
                    CNY
                  </span>
                </div>
              </div>
              <div className="text-right z-10">
                <div className="text-slate-500 text-xs font-medium uppercase tracking-wider mb-1">
                  持仓盈亏 (Total PnL)
                </div>
                <div
                  className={`text-2xl font-bold font-mono flex items-center gap-1 justify-end ${getPnLColor(
                    analysisResult.total.actualPnL
                  )}`}
                >
                  {analysisResult.total.actualPnL >= 0 ? (
                    <ArrowUpRight size={20} />
                  ) : (
                    <ArrowDownRight size={20} />
                  )}
                  {fmtPnL(analysisResult.total.actualPnL)}
                </div>
              </div>
            </div>
            <div className="flex-1 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between shadow-sm">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-slate-500 text-xs font-medium uppercase tracking-wider mb-1 flex items-center gap-1">
                    <ShieldAlert size={12} /> 账户风险度 (Risk)
                  </div>
                  <div
                    className={`text-3xl font-bold font-mono ${
                      analysisResult.total.riskDegree > 0.8
                        ? "text-rose-600"
                        : analysisResult.total.riskDegree > 0.6
                        ? "text-amber-500"
                        : "text-emerald-500"
                    }`}
                  >
                    {(analysisResult.total.riskDegree * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 text-xs font-medium uppercase tracking-wider mb-1">
                    占用保证金 (Margin)
                  </div>
                  <div className="text-xl font-bold font-mono text-amber-600">
                    {analysisResult.total.currentMargin?.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    analysisResult.total.riskDegree > 0.8
                      ? "bg-rose-500"
                      : analysisResult.total.riskDegree > 0.6
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  }`}
                  style={{
                    width: `${Math.min(
                      analysisResult.total.riskDegree * 100,
                      100
                    )}%`,
                  }}
                ></div>
              </div>
            </div>
          </div>
          <div className="col-span-12 md:col-span-7 bg-white rounded-xl border border-slate-200 p-4 flex flex-col shadow-sm min-h-[250px]">
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Layers size={12} /> 收益归因瀑布图
              </h3>
            </div>
            <div className="flex-1 w-full h-full min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={waterfallData}
                  margin={{ top: 20, right: 10, left: 0, bottom: 0 }}
                  barSize={32}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    stroke="transparent"
                    interval={0}
                    tickMargin={5}
                  />
                  <YAxis hide />
                  <RechartsTooltip
                    cursor={{ fill: "rgba(0,0,0,0.03)" }}
                    contentStyle={{
                      backgroundColor: "#fff",
                      borderColor: "#e2e8f0",
                      color: "#1e293b",
                      fontSize: "12px",
                      borderRadius: "6px",
                      boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                    }}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1} />
                  <Bar
                    dataKey="value"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  >
                    {waterfallData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                    <LabelList
                      dataKey="value"
                      position="top"
                      formatter={(val) =>
                        Math.abs(val) > 1000
                          ? (val / 1000).toFixed(2) + "k"
                          : val.toFixed(0)
                      }
                      style={{ fontSize: 10, fill: "#64748b", fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Table - Enhanced with Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col shadow-sm mb-6">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-col gap-3 bg-slate-50/50">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Briefcase size={16} className="text-indigo-600" /> 持仓归因明细
              </h3>
              <div className="flex items-center gap-2">
                {/* 1. Account Select */}
                <select
                  value={activeAccountId}
                  onChange={(e) => setActiveAccountId(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded px-2 py-1.5 outline-none focus:border-indigo-500 font-medium cursor-pointer min-w-[100px]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>

                {/* 2. Exchange Select */}
                <select
                  value={filterExchange}
                  onChange={(e) => setFilterExchange(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded px-2 py-1.5 outline-none focus:border-indigo-500 font-medium cursor-pointer min-w-[100px]"
                >
                  <option value="all">所有交易所</option>
                  {filterOptions.exchanges.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>

                {/* 3. Product Select */}
                <select
                  value={filterProduct}
                  onChange={(e) => setFilterProduct(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded px-2 py-1.5 outline-none focus:border-indigo-500 font-medium cursor-pointer min-w-[100px]"
                >
                  <option value="all">所有品种</option>
                  {filterOptions.products.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                {/* 4. Underlying Select */}
                <select
                  value={filterUnderlying}
                  onChange={(e) => setFilterUnderlying(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded px-2 py-1.5 outline-none focus:border-indigo-500 font-medium cursor-pointer min-w-[100px]"
                >
                  <option value="all">所有标的</option>
                  {filterOptions.underlyings.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">合约名称</th>
                  <th className="px-4 py-3 font-semibold text-right">持仓</th>
                  <th className="px-4 py-3 font-semibold text-right">最新价</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    占用保证金
                  </th>
                  <th className="px-4 py-3 font-semibold text-right">
                    持仓盈亏
                  </th>
                  <th className="px-4 py-3 font-semibold text-right text-slate-600">
                    Delta PnL
                  </th>
                  <th className="px-4 py-3 font-semibold text-right text-slate-600">
                    Gamma PnL
                  </th>
                  <th className="px-4 py-3 font-semibold text-right text-slate-600">
                    Vega PnL
                  </th>
                  <th className="px-4 py-3 font-semibold text-right text-slate-600">
                    Theta PnL
                  </th>
                  <th className="px-4 py-3 font-semibold text-right text-slate-400">
                    当日剩余
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysisResult.displayRows?.map((row, idx) => {
                  // Added optional chaining
                  if (row.isGroupHeader) {
                    return (
                      <tr
                        key={`group-${idx}`}
                        className="bg-slate-50/80 font-bold text-slate-700"
                      >
                        <td className="px-5 py-2 flex items-center gap-2 text-indigo-700">
                          {row.key}
                          <span className="text-[10px] bg-indigo-100 text-indigo-600 px-1.5 rounded-full">
                            {row.children.length}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right text-xs text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-2 text-right text-xs text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-2 text-right text-amber-600 font-mono text-xs">
                          {Math.round(row.stats.margin).toLocaleString()}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-mono text-xs ${getPnLColor(
                            row.stats.actualPnL
                          )}`}
                        >
                          {Math.round(row.stats.actualPnL).toLocaleString()}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-slate-600">
                          {Math.round(row.stats.deltaPnL).toLocaleString()}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-slate-600">
                          {Math.round(row.stats.gammaPnL).toLocaleString()}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-slate-600">
                          {Math.round(row.stats.vegaPnL).toLocaleString()}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-slate-600">
                          {Math.round(row.stats.thetaPnL).toLocaleString()}
                        </td>
                        <td className="px-4 py-2 text-right text-xs text-slate-400">
                          —
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr
                      key={idx}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-5 py-3 pl-8">
                        <div className="font-bold text-slate-800">
                          {row.alias}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono tracking-wide">
                          {row.id}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <div
                          className={
                            row.size < 0 ? "text-emerald-600" : "text-red-600"
                          }
                        >
                          {row.size}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <div className="text-[10px] text-slate-700 font-bold">
                          {row.O_curr.toFixed(1)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {row.margin > 0
                          ? Math.round(row.margin).toLocaleString()
                          : "-"}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold ${getPnLColor(
                          row.actualPnL
                        )}`}
                      >
                        {Math.round(row.actualPnL).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600">
                        {Math.round(row.deltaPnL)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600">
                        {Math.round(row.gammaPnL)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600">
                        {Math.round(row.vegaPnL)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600">
                        {Math.round(row.thetaPnL)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400 text-xs">
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {row.remainingDays}天
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {/* Summary Row */}
                {analysisResult.summaryRow && (
                  <tr className="bg-slate-100/80 font-bold border-t border-slate-200">
                    <td className="px-5 py-3 pl-8 text-slate-700">
                      总计 (Filtered)
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400">—</td>
                    <td className="px-4 py-3 text-right text-slate-400">—</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {Math.round(
                        analysisResult.summaryRow.margin
                      ).toLocaleString()}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono ${getPnLColor(
                        analysisResult.summaryRow.actualPnL
                      )}`}
                    >
                      {Math.round(
                        analysisResult.summaryRow.actualPnL
                      ).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {Math.round(
                        analysisResult.summaryRow.deltaPnL
                      ).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {Math.round(
                        analysisResult.summaryRow.gammaPnL
                      ).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {Math.round(
                        analysisResult.summaryRow.vegaPnL
                      ).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {Math.round(
                        analysisResult.summaryRow.thetaPnL
                      ).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400">—</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tabbed Analysis Section */}
        <div className="bg-white rounded-xl border border-slate-200 mb-6 shadow-sm flex flex-col h-[520px] relative overflow-hidden">
          {/* Tab Header */}
          <div className="flex border-b border-slate-200">
            <button
              onClick={() => setActiveStressTab("chart")}
              className={`flex items-center gap-2 px-6 py-4 text-sm font-bold border-b-2 transition-colors ${
                activeStressTab === "chart"
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/30"
                  : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <IconLineChart size={16} /> 损益走势推演
            </button>
            <button
              onClick={() => setActiveStressTab("matrix")}
              className={`flex items-center gap-2 px-6 py-4 text-sm font-bold border-b-2 transition-colors ${
                activeStressTab === "matrix"
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/30"
                  : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <LayoutGrid size={16} /> 压力测试矩阵
            </button>
          </div>

          {/* Tab Content */}
          <div className="flex-1 p-5 overflow-hidden flex flex-col relative">
            {/* 1. PnL Chart Content */}
            {activeStressTab === "chart" && (
              <div className="flex flex-col h-full animate-in fade-in duration-300">
                <div className="flex justify-between items-center mb-4 h-8 shrink-0">
                  <div className="flex items-center gap-4 text-xs text-slate-600">
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 bg-indigo-600 rounded-full"></span>{" "}
                      <span>当期收益 (Current)</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 bg-amber-600 rounded-full"></span>{" "}
                      <span>到期收益 (Maturity)</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 bg-slate-50 px-2 py-1.5 rounded border border-slate-200">
                      <Calendar size={12} className="text-slate-400" />
                      <span className="text-[10px] text-slate-500 font-bold uppercase w-12">
                        时间推演
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        step="1"
                        value={chartDaysOffset}
                        onChange={(e) =>
                          setChartDaysOffset(Number(e.target.value))
                        }
                        className="w-16 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs text-right outline-none focus:border-indigo-500"
                      />
                      <span className="text-xs font-mono text-indigo-700 w-12 text-right">
                        +{chartDaysOffset}天
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-slate-50 px-2 py-1.5 rounded border border-slate-200">
                      <Zap size={12} className="text-slate-400" />
                      <span className="text-[10px] text-slate-500 font-bold uppercase w-12">
                        波动率
                      </span>
                      <input
                        type="number"
                        min="-50"
                        max="50"
                        step="1"
                        value={Math.round(chartVolOffset * 100)}
                        onChange={(e) =>
                          setChartVolOffset(Number(e.target.value) / 100)
                        }
                        className="w-16 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs text-right outline-none focus:border-indigo-500"
                      />
                      <span className="text-xs font-mono text-indigo-700 w-12 text-right">
                        {chartVolOffset > 0 ? "+" : ""}
                        {(chartVolOffset * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex-1 w-full min-h-0 border rounded-lg bg-slate-50/50 p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={pnlChartData}
                      margin={{ top: 10, right: 10, left: 20, bottom: 25 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10, fill: "#64748b" }}
                        interval={4}
                        tickMargin={8}
                        label={{
                          value: "标的价格变动 (%)",
                          position: "insideBottom",
                          offset: -20,
                          fontSize: 10,
                          fill: "#94a3b8",
                        }}
                      />
                      <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          borderColor: "#e2e8f0",
                          fontSize: "12px",
                          borderRadius: "6px",
                        }}
                        formatter={(val) => Math.round(val).toLocaleString()}
                      />
                      <ReferenceLine
                        y={0}
                        stroke="#94a3b8"
                        strokeDasharray="3 3"
                      />
                      <Line
                        type="monotone"
                        dataKey="current"
                        stroke="#4f46e5"
                        strokeWidth={2}
                        dot={false}
                        animationDuration={300}
                      />
                      <Line
                        type="monotone"
                        dataKey="maturity"
                        stroke="#d97706"
                        strokeWidth={2}
                        dot={false}
                        strokeDasharray="5 5"
                        animationDuration={300}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* 2. Stress Matrix Content */}
            {activeStressTab === "matrix" && (
              <div className="flex flex-col h-full animate-in fade-in duration-300 relative">
                {isStressSettingsOpen && (
                  <div className="absolute top-10 right-0 z-30 bg-white border border-slate-200 shadow-xl rounded-lg p-4 flex flex-col gap-3 min-w-[300px]">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2 mb-1">
                      <span className="text-xs font-bold text-slate-700">
                        压力测试参数配置
                      </span>
                      <button onClick={() => setIsStressSettingsOpen(false)}>
                        <X
                          size={14}
                          className="text-slate-400 hover:text-slate-600"
                        />
                      </button>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500 font-bold uppercase">
                        标的模拟 (Spot)
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600 w-8">范围:</span>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded px-2">
                          <span>±</span>
                          <input
                            type="number"
                            value={stressSpotRange}
                            onChange={(e) =>
                              setStressSpotRange(Number(e.target.value))
                            }
                            className="w-8 bg-transparent text-center outline-none"
                          />
                          <span>%</span>
                        </div>
                        <span className="text-slate-600 w-8 pl-2">步长:</span>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded px-2">
                          <input
                            type="number"
                            value={stressSpotStep}
                            onChange={(e) =>
                              setStressSpotStep(Number(e.target.value))
                            }
                            className="w-8 bg-transparent text-center outline-none"
                          />
                          <span>%</span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500 font-bold uppercase">
                        波动率模拟 (IV)
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600 w-8">范围:</span>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded px-2">
                          <span>±</span>
                          <input
                            type="number"
                            value={stressVolRange}
                            onChange={(e) =>
                              setStressVolRange(Number(e.target.value))
                            }
                            className="w-8 bg-transparent text-center outline-none"
                          />
                          <span>%</span>
                        </div>
                        <span className="text-slate-600 w-8 pl-2">步长:</span>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded px-2">
                          <input
                            type="number"
                            value={stressVolStep}
                            onChange={(e) =>
                              setStressVolStep(Number(e.target.value))
                            }
                            className="w-8 bg-transparent text-center outline-none"
                          />
                          <span>%</span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1 border-t border-slate-100 pt-2">
                      <div className="text-[10px] text-slate-500 font-bold uppercase">
                        显示设置
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600">盈亏单位:</span>
                        <div className="bg-slate-100 p-0.5 rounded flex text-[10px] font-bold border border-slate-200">
                          {[
                            { id: "base", label: "¥" },
                            { id: "k", label: "K¥" },
                            { id: "m", label: "M¥" },
                          ].map((u) => (
                            <button
                              key={u.id}
                              onClick={() => setPnlUnit(u.id)}
                              className={`px-2 py-1 rounded transition-all ${
                                pnlUnit === u.id
                                  ? "bg-white text-indigo-700 shadow-sm"
                                  : "text-slate-400 hover:text-slate-600"
                              }`}
                            >
                              {u.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mb-4 flex justify-between items-center shrink-0">
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium">
                      情景分析: 标的价格变化 (X轴) vs 波动率变化 (Y轴)
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() =>
                        setIsStressSettingsOpen(!isStressSettingsOpen)
                      }
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-all ${
                        isStressSettingsOpen
                          ? "bg-slate-100 border-slate-300 text-slate-800"
                          : "bg-white border-slate-200 text-slate-500 hover:text-indigo-600"
                      }`}
                    >
                      <Sliders size={14} /> 参数设置
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        显示指标:
                      </span>
                      <select
                        value={stressMetric}
                        onChange={(e) => setStressMetric(e.target.value)}
                        className="bg-white border border-slate-300 text-slate-700 text-xs rounded px-2 py-1.5 outline-none focus:border-indigo-500 font-medium cursor-pointer"
                      >
                        <option value="pnl">盈亏变动 (PnL)</option>
                        <option value="risk">风险度 (Risk)</option>
                        <option value="delta">Delta ($)</option>
                        <option value="gamma">Gamma ($)</option>
                        <option value="vega">Vega ($)</option>
                        <option value="theta">Theta ($)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {stressResult && (
                  <div className="flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-50/50">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th className="p-3 text-slate-500 font-bold border-b border-slate-200 bg-slate-100 w-24 text-center border-r border-slate-200">
                            IV \ Spot
                          </th>
                          {stressResult.spotShocks.map((s) => (
                            <th
                              key={s}
                              className={`p-3 font-mono border-b border-slate-200 bg-slate-100 text-center min-w-[80px] ${
                                s === 0
                                  ? "text-indigo-600 font-bold"
                                  : "text-slate-600"
                              }`}
                            >
                              {s > 0 ? "+" : ""}
                              {(s * 100).toFixed(0)}%
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {stressResult.matrix.map((row, rIdx) => (
                          <tr key={rIdx}>
                            <td
                              className={`p-3 font-mono border-r border-slate-200 bg-slate-100 text-center border-b border-slate-200/50 sticky left-0 z-10 ${
                                row.volChange === 0
                                  ? "text-indigo-600 font-bold"
                                  : "text-slate-600"
                              }`}
                            >
                              {row.volChange > 0 ? "+" : ""}
                              {(row.volChange * 100).toFixed(0)}%
                            </td>
                            {row.row.map((cell, cIdx) => {
                              let val = 0;
                              let content = "";

                              // Helper for formatting cash
                              const formatCash = (v) =>
                                pnlUnit === "m"
                                  ? (v / 1000000).toFixed(2) + "M"
                                  : pnlUnit === "k"
                                  ? (v / 1000).toFixed(1) + "K"
                                  : Math.round(v).toLocaleString();

                              if (stressMetric === "pnl") {
                                val = cell.pnlChange;
                                content = formatCash(val);
                              } else if (stressMetric === "risk") {
                                val = cell.risk;
                                content = (val * 100).toFixed(0) + "%";
                              } else if (stressMetric === "delta") {
                                val = cell.deltaCash;
                                content = formatCash(val);
                              } else if (stressMetric === "gamma") {
                                val = cell.gammaCash;
                                content = formatCash(val);
                              } else if (stressMetric === "vega") {
                                val = cell.vegaCash;
                                content = formatCash(val);
                              } else if (stressMetric === "theta") {
                                val = cell.thetaCash;
                                content = formatCash(val);
                              }

                              // Use calculated dynamic min/max for heatmap scaling
                              const style = getHeatmapStyle(
                                val,
                                stressResult.metricMin,
                                stressResult.metricMax,
                                stressMetric
                              );

                              let borderColor = "border-slate-200/50";
                              if (
                                row.volChange === 0 &&
                                stressResult.spotShocks[cIdx] === 0
                              )
                                borderColor = "border-indigo-500 border-2";

                              return (
                                <td
                                  key={cIdx}
                                  className={`p-2 text-center border ${borderColor} transition-all hover:scale-110 hover:z-20 hover:shadow-lg relative cursor-default`}
                                  style={style}
                                >
                                  <div className="font-mono font-bold">
                                    {content}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="h-2"></div>
      </div>
    </div>
  );
};

export default App;
