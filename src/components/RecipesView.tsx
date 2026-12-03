import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChefHat,
  Clock,
  Info,
  Loader2,
  RefreshCw,
  Repeat,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import { auth } from '../firebase/config';
import {
  formatLocalDateISO,
  formatRelativeExpiryLabel,
  getDaysUntilExpiry,
  getEffectiveStatus,
} from '../utils/expiry';
import {
  getEffectiveProduceFreshnessStatus,
  isProduceItem,
} from '../utils/produceFreshness';

interface SuggestedRecipe {
  recipeName: string;
  mealType: string;
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  usesExpiringIngredients: string[];
  availableIngredients: string[];
  missingIngredients: string[];
  substitutions: string[];
  instructions: string[];
}

const MEAL_TYPE_OPTIONS = ['Any', 'Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;
const DIETARY_OPTIONS = ['Any', 'Vegetarian', 'Non-Vegetarian', 'Vegan'] as const;
const PREP_TIME_OPTIONS = [
  { label: 'Any prep time', value: '' },
  { label: 'Under 15 min', value: '15' },
  { label: 'Under 30 min', value: '30' },
  { label: 'Under 45 min', value: '45' },
] as const;

export const RecipesView: React.FC = () => {
  const { items } = usePantry();
  const { user } = useAuth();

  const [mealType, setMealType] = useState<string>('Any');
  const [dietaryPreference, setDietaryPreference] = useState<string>('Any');
  const [maxPrepStr, setMaxPrepStr] = useState<string>('');
  const [recipes, setRecipes] = useState<SuggestedRecipe[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const generatingLockRef = useRef(false);

  // Strictly filter out consumed and expired items so expired food is never recommended
  const safeExpiringSoon = useMemo(() => {
    return items
      .filter((item) => getEffectiveStatus(item) === 'active')
      .map((item) => ({
        item,
        days: getDaysUntilExpiry(item.expiryDate),
        freshness: isProduceItem(item) ? getEffectiveProduceFreshnessStatus(item) : undefined,
      }))
      .filter((entry) => entry.freshness !== 'Past Estimated Date')
      .sort((a, b) => {
        const aUrgent =
          a.freshness === 'Needs Attention' ? 0 : a.freshness === 'Use Soon' ? 1 : 2;
        const bUrgent =
          b.freshness === 'Needs Attention' ? 0 : b.freshness === 'Use Soon' ? 1 : 2;
        if (aUrgent !== bUrgent) return aUrgent - bUrgent;
        return (a.days ?? 999) - (b.days ?? 999);
      });
  }, [items]);

  const useBeforeExpireItems = useMemo(() => {
    return safeExpiringSoon.filter(
      (entry) =>
        (entry.days !== null && entry.days <= 5) ||
        entry.freshness === 'Needs Attention' ||
        entry.freshness === 'Use Soon'
    );
  }, [safeExpiringSoon]);

  const expiredItems = useMemo(() => {
    return items.filter(
      (item) =>
        getEffectiveStatus(item) === 'expired' ||
        (isProduceItem(item) && getEffectiveProduceFreshnessStatus(item) === 'Past Estimated Date')
    );
  }, [items]);

  const buildDemoPreviewRecipes = (regenerate = false): SuggestedRecipe[] => {
    const activeLines = safeExpiringSoon.map(
      (e) => `${e.item.productName} (${e.item.quantity} ${e.item.unit})`
    );
    const hasTomato = activeLines.some((n) => n.toLowerCase().includes('tomato'));
    const hasDairy = activeLines.some(
      (n) => n.toLowerCase().includes('milk') || n.toLowerCase().includes('curd')
    );

    const setA: SuggestedRecipe[] = [
      {
        recipeName: 'Quick Spiced Tomato & Herb Yogurt Toast',
        mealType: mealType === 'Any' ? 'Breakfast' : mealType,
        prepTimeMinutes: 8,
        cookTimeMinutes: 7,
        usesExpiringIngredients: [
          hasTomato ? 'Vine Tomatoes' : safeExpiringSoon[0]?.item.productName || 'Fresh Produce',
          hasDairy ? 'Natural Curd (Yogurt)' : safeExpiringSoon[1]?.item.productName || 'Dairy',
        ],
        availableIngredients: activeLines.slice(0, 3),
        missingIngredients: ['2 garlic cloves (missing)', '1 tbsp olive oil (missing)', '1 tsp dried oregano (missing)'],
        substitutions: [
          'No olive oil? Use butter or neutral cooking oil.',
          'No fresh garlic? Use 1/4 tsp garlic powder.',
        ],
        instructions: [
          'Dice tomatoes and sauté gently in olive oil with minced garlic and oregano for 5–6 minutes.',
          'Toast bread slices in a dry skillet until crisp and golden.',
          'Spread whisked curd over warm toast and spoon warm tomato mixture on top.',
        ],
      },
      {
        recipeName: 'Warm Banana & Cinnamon Milk Porridge',
        mealType: mealType === 'Any' ? 'Breakfast' : mealType,
        prepTimeMinutes: 5,
        cookTimeMinutes: 10,
        usesExpiringIngredients: safeExpiringSoon.slice(0, 2).map((s) => s.item.productName),
        availableIngredients: activeLines.slice(0, 3),
        missingIngredients: ['1/2 cup rolled oats (missing)', '1/2 tsp ground cinnamon (missing)'],
        substitutions: [
          'No rolled oats? Use semolina or toasted crushed bread.',
        ],
        instructions: [
          'Slice bananas and dice apples into bite-sized pieces.',
          'Simmer milk with oats over medium-low heat for 7–8 minutes until creamy.',
          'Fold in bananas, apples, and cinnamon right before serving.',
        ],
      },
    ];

    const setB: SuggestedRecipe[] = [
      {
        recipeName: 'Pantry Fresh Apple & Curd Parfait Bowl',
        mealType: mealType === 'Any' ? 'Snacks' : mealType,
        prepTimeMinutes: 7,
        cookTimeMinutes: 0,
        usesExpiringIngredients: safeExpiringSoon.slice(0, 2).map((s) => s.item.productName),
        availableIngredients: activeLines.slice(0, 3),
        missingIngredients: ['1 tbsp honey or maple syrup (missing)'],
        substitutions: ['No honey? Use 1 tsp brown sugar or ripe mashed banana for sweetness.'],
        instructions: [
          'Chop fresh apples and slice ripe bananas into small cubes.',
          'Whisk natural curd smoothly and layer with fruit and crushed whole wheat biscuits.',
          'Serve immediately while biscuits stay crunchy.',
        ],
      },
    ];

    return regenerate ? setB : setA;
  };

  const handleGenerateRecipes = async (isRegenerate = false) => {
    if (generatingLockRef.current || loading) return;
    setError('');
    setIsDemoPreview(false);

    if (safeExpiringSoon.length === 0) {
      setError('Add at least one active non-expired product to your pantry first.');
      return;
    }

    const isVerifiedFirebaseUser = Boolean(
      user && !user.isDemoSession && user.emailVerified && auth.currentUser
    );

    if (!isVerifiedFirebaseUser) {
      setIsDemoPreview(true);
      setRecipes(buildDemoPreviewRecipes(isRegenerate));
      return;
    }

    generatingLockRef.current = true;
    setLoading(true);
    try {
      const token = await auth.currentUser!.getIdToken();
      const response = await fetch('/api/recipes/suggest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mealType,
          dietaryPreference,
          maxPrepMinutes: maxPrepStr ? Number(maxPrepStr) : null,
          excludeRecipeNames: isRegenerate ? recipes.map((r) => r.recipeName) : [],
          todayIso: formatLocalDateISO(new Date()),
          ingredients: safeExpiringSoon.map(({ item, days, freshness }) => ({
            productName: item.productName,
            quantity: item.quantity,
            unit: item.unit,
            expiryDate: item.expiryDate,
            daysUntilExpiry: days,
            freshnessStatus: freshness,
            category: item.category,
          })),
        }),
      });

      const rawText = await response.text();
      let data: {
        recipes?: SuggestedRecipe[];
        error?: string;
        errorCode?: string;
      } = {};

      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        // Non-JSON response handled below
      }

      if (!response.ok) {
        const codeTag = data.errorCode ? ` [${data.errorCode}]` : '';
        setError(
          data.error
            ? `${data.error}${codeTag}`
            : rawText.trim().startsWith('<')
              ? `The AI recipe service returned an HTML error page (HTTP ${response.status}). Check your Gemini API key in Settings > Secrets.`
              : `Could not generate AI recipe suggestions (HTTP ${response.status}).`
        );
        return;
      }

      if (!Array.isArray(data.recipes)) {
        setError('AI recipe service returned an unexpected response format.');
        return;
      }

      setRecipes(data.recipes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Network error while requesting recipe suggestions.'
      );
    } finally {
      generatingLockRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            Smart Pantry Recipe Generator
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Generates zero-waste recipes using your actual pantry stock, prioritizing expiring items
            and separating available vs. missing ingredients.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Meal type"
            value={mealType}
            onChange={(e) => setMealType(e.target.value)}
            className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
          >
            {MEAL_TYPE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                Meal: {opt}
              </option>
            ))}
          </select>

          <select
            aria-label="Dietary preference"
            value={dietaryPreference}
            onChange={(e) => setDietaryPreference(e.target.value)}
            className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
          >
            {DIETARY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                Diet: {opt}
              </option>
            ))}
          </select>

          <select
            aria-label="Preparation time"
            value={maxPrepStr}
            onChange={(e) => setMaxPrepStr(e.target.value)}
            className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
          >
            {PREP_TIME_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading || safeExpiringSoon.length === 0}
            onClick={() => void handleGenerateRecipes(false)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Recipes
              </>
            )}
          </button>

          {recipes.length > 0 && (
            <button
              type="button"
              disabled={loading || safeExpiringSoon.length === 0}
              onClick={() => void handleGenerateRecipes(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14532D] bg-[#F0F7F2] px-3.5 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate
            </button>
          )}
        </div>
      </div>

      {/* Use These Before They Expire Highlight Section */}
      <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold tracking-wide text-[#141D16]">
              USE THESE BEFORE THEY EXPIRE ({useBeforeExpireItems.length})
            </h2>
            <p className="text-xs text-[#4B584E]">
              Items needing attention first—prioritized automatically in every AI recipe prompt.
            </p>
          </div>
          <button
            type="button"
            disabled={loading || safeExpiringSoon.length === 0}
            onClick={() => void handleGenerateRecipes(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50 self-start sm:self-auto cursor-pointer"
          >
            <ChefHat className="h-3.5 w-3.5" />
            Cook With Priority Items
          </button>
        </div>

        {useBeforeExpireItems.length === 0 ? (
          <p className="text-xs text-[#4B584E]">
            No items are within 5 days of expiry right now. Click <strong>Generate Recipes</strong>{' '}
            to cook with your active pantry ingredients.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {useBeforeExpireItems.slice(0, 8).map(({ item, freshness }) => {
              const rel = formatRelativeExpiryLabel(item);
              return (
                <div
                  key={item.itemId}
                  className="rounded-lg border border-amber-200 bg-white p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#141D16]">{item.productName}</div>
                    <div className="text-[#6A766D] tabular-nums">
                      {item.quantity} {item.unit}
                      {freshness ? ` · ${freshness}` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold text-amber-800 tabular-nums">
                    {rel.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {user?.isDemoSession && (
        <div className="flex items-start gap-3 rounded-xl border border-[#D4DDD1] bg-[#F0F7F2] p-4 text-xs text-[#14532D]">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Demo Mode:</span> Clicking{' '}
            <strong>Generate Recipes</strong> loads sample preview recipes for your demo products.
            Sign in with a verified Google or Email account to run live Gemini AI recipe generation.
          </div>
        </div>
      )}

      {expiredItems.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
          <div>
            <span className="font-semibold">Safety filter active:</span> {expiredItems.length}{' '}
            expired/past-estimated product(s) ({expiredItems.map((e) => e.productName).join(', ')})
            are automatically excluded from recipe prompts.
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-4">
          <h2 className="font-display text-base font-bold text-[#141D16]">
            Active Pantry Inventory ({safeExpiringSoon.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#4B584E]">
            Sorted by urgency &amp; nearest expiry date
          </p>

          {safeExpiringSoon.length === 0 ? (
            <p className="mt-4 text-xs text-[#6A766D]">
              No active non-expired ingredients found in your pantry.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E3E7E1]">
              {safeExpiringSoon.slice(0, 10).map(({ item }) => {
                const rel = formatRelativeExpiryLabel(item);
                return (
                  <li key={item.itemId} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-[#141D16]">{item.productName}</div>
                      <div className="text-[#6A766D] tabular-nums">
                        {item.quantity} {item.unit}
                      </div>
                    </div>
                    <span
                      className={`font-semibold tabular-nums ${
                        rel.tone === 'warning' || rel.tone === 'urgent'
                          ? 'text-amber-700'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {rel.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-4 lg:col-span-8">
          {recipes.length === 0 ? (
            <div className="rounded-xl border border-[#E3E7E1] bg-white p-8 text-center">
              <ChefHat className="mx-auto h-9 w-9 text-[#14532D]" />
              <h3 className="mt-3 font-display text-base font-bold text-[#141D16]">
                Ready to Rescue Expiring Groceries
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-[#4B584E]">
                Choose your meal type, dietary preference, and prep time above, then click{' '}
                <strong>Generate Recipes</strong> for step-by-step dishes with ingredient quantities
                and substitutions.
              </p>
            </div>
          ) : (
            <>
              {isDemoPreview && (
                <div className="text-xs font-medium text-[#4B584E]">
                  Showing Demo Preview recipes · Sign in to generate live custom Gemini AI recipes
                </div>
              )}

              {recipes.map((recipe) => (
                <article
                  key={recipe.recipeName}
                  className="rounded-xl border border-[#E3E7E1] bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <ChefHat className="h-5 w-5 text-[#14532D]" />
                        <h3 className="font-display text-lg font-bold text-[#141D16]">
                          {recipe.recipeName}
                        </h3>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#4B584E]">
                        <span className="font-semibold text-[#14532D]">{recipe.mealType}</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-[#14532D]" />
                          Prep {recipe.prepTimeMinutes}m · Cook {recipe.cookTimeMinutes}m (Total{' '}
                          {recipe.prepTimeMinutes + recipe.cookTimeMinutes}m)
                        </span>
                      </div>
                    </div>

                    {recipe.usesExpiringIngredients.length > 0 && (
                      <div className="text-xs font-semibold text-[#14532D]">
                        Rescues: {recipe.usesExpiringIngredients.join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg bg-[#F0F7F2]/60 p-3">
                      <div className="font-semibold text-[#14532D]">
                        Available in Your Pantry
                      </div>
                      <ul className="mt-1.5 list-disc pl-4 space-y-1 text-[#141D16]">
                        {recipe.availableIngredients.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg bg-[#F8F9F7] p-3">
                      <div className="font-semibold text-[#141D16]">
                        Missing Ingredients Needed
                      </div>
                      {recipe.missingIngredients.length === 0 ? (
                        <p className="mt-1.5 text-[#15803D]">
                          You already have everything needed!
                        </p>
                      ) : (
                        <ul className="mt-1.5 list-disc pl-4 space-y-1 text-[#4B584E]">
                          {recipe.missingIngredients.map((m) => (
                            <li key={m}>{m}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {recipe.substitutions.length > 0 && (
                    <div className="rounded-lg border border-[#E3E7E1] bg-[#FBFDFB] px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-[#14532D]">
                        <Repeat className="h-3.5 w-3.5" />
                        Possible Substitutions
                      </div>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#4B584E]">
                        {recipe.substitutions.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="border-t border-[#E3E7E1] pt-3">
                    <div className="text-xs font-semibold text-[#141D16]">
                      Step-by-Step Cooking Instructions
                    </div>
                    <ol className="mt-1.5 list-decimal pl-4 space-y-1 text-xs text-[#4B584E]">
                      {recipe.instructions.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </article>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
