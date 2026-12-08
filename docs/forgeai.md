# ForgeAI: how the PC builder works

ForgeAI has three parts. Only one of them uses AI, and even there the AI never has the last word:
every build it proposes is checked by plain Java rules before a customer sees it.

| Part | Endpoint | Who | AI? |
|---|---|---|---|
| Live compatibility check (manual builder) | `POST /api/forge/check` | everyone | no |
| Budget optimizer | `POST /api/forge/optimize` | everyone | no |
| AI recommendation (budget + use case -> one build + trade-offs) | `POST /api/forge/recommend` | logged-in | yes, with a Java fallback |
| AI advice on your own build (trade-offs) | `POST /api/forge/advise` | logged-in | yes, with a Java fallback |

Code: `backend/.../forge` (rules), `forge/ai` (Gemini client), `service/CompatibilityService`,
`BudgetOptimizerService`, `RecommendationService`, `TradeOffService`, `RuleBasedBuilder`. Frontend: `frontend/src/app/features/forge`.

## 1. The rule engine (plain Java, no AI)

Every rule implements one interface:

```java
public interface CompatibilityRule {
    List<Issue> check(BuildParts build);   // empty = fine
}
```

Each rule is a Spring bean, so `CompatibilityService` receives all of them; adding a rule means adding one
class. `BuildParts` holds the chosen parts' specs as plain values (no database), which keeps the rules
easy to unit-test. A rule skips itself while the two parts it compares aren't both chosen yet; that is what
makes checking *while* the customer picks parts possible.

| Rule | Compares | Fails when |
|---|---|---|
| `SocketRule` | CPU, motherboard | sockets differ (e.g. AM5 vs LGA1700) |
| `RamTypeRule` | motherboard, RAM | DDR4 kit on a DDR5 board (or the reverse) |
| `RamSlotsRule` | motherboard, RAM | more modules than slots, or more GB than the board supports |
| `PsuWattageRule` | CPU, GPU, PSU | PSU below the estimate (ERROR) or under 30% headroom (WARNING) |
| `CaseSizeRule` | motherboard, case | board form factor bigger than the case takes (ATX in a Mini-ITX case) |
| `GpuLengthRule` | GPU, case | card longer than the case's maximum |
| `PsuSizeRule` | PSU, case | ATX power supply in an SFX-only case |
| `CoolerSocketRule` | cooler, CPU | cooler doesn't list the CPU's socket |
| `CoolerHeightRule` | air cooler, case | cooler taller than the case allows |
| `RadiatorFitRule` | liquid cooler, case | radiator bigger than the case's radiator mount |

Wattage estimate: CPU TDP + GPU TDP + 100 W for the rest of the system.

The report also says whether the build is **complete** (`missingParts`): a CPU, motherboard, RAM, storage,
PSU, case and cooler are always needed; a graphics card only when the CPU has no integrated graphics.
A build may hold at most one CPU, board, GPU, PSU, case and cooler; RAM and storage can be several.

Every rule has its own JUnit test class (`backend/src/test/.../forge/rules`).

## 2. The budget optimizer (plain Java)

`BudgetOptimizerService`, for any compatible build. For each part it tries the cheaper in-stock products of
the same type and keeps a swap only if the build stays compatible, nothing new goes missing and no new
warning appears. Each product has a `performance_score` (0-100):

- **SAME_PERFORMANCE**: cheaper, same or higher score.
- **SMALL_CUT**: at most 10 points lower for at least $40 saved, ranked by dollars saved per point lost.
  Never on the use case's key parts (gaming: GPU; editing: CPU + RAM; streaming: CPU + GPU; programming: CPU).
- **WORTH_UPGRADE**: at most 10% of the budget more for at least 8 points more; only CPU, GPU, RAM or storage
  (a pricier case or PSU scores higher but doesn't make the PC faster).
- A swap may never make a RAM kit or a drive smaller (a 1 TB SSD is not "the same" as a 4 TB one).

`optimized` combines the best swaps one by one and re-checks them together, because two swaps that are
fine alone can clash.

## 3. AI recommendations (Google Gemini)

```
customer: budget + use case + optional wishes
   |
   v
CatalogPrompt: every active, in-stock PC part, one line each with the specs the rules check
   |
   v
Gemini (strict JSON schema) ----> build = list of catalog product ids
   |
   v
Java checks: ids exist in the catalog, in stock, the 10 rules, complete, within budget
   |-- passes ---------------------------------------------> shown
   |-- fails: the problems are sent back to Gemini ONCE ---> checked again -> shown, or 422
   v
TradeOffService: Gemini proposes SAVE / UPGRADE swaps, Java keeps only valid ones,
                 the optimizer fills the empty places (max 3 of each)
```

Design rules:

- **The AI only chooses from our catalog.** The prompt lists the products; the answer must be JSON that
  matches a schema (`responseSchema` mirrors the `AiRecommendation` Java records; a test keeps the two equal).
  Unknown ids, out-of-stock parts and broken builds are refused by Java.
- **One retry with the errors.** If no build passes, the rule messages go back to the AI once.
- **Over budget is not an error.** If nothing compatible fits the budget, the cheapest build that is fine
  except for the price is shown with a message ("costs $X, $Y more"). The cheapest complete PC in the
  catalog is about $575.
- **Trade-offs are filtered by the same limits as the optimizer.** `tradeOffSource` says where they came
  from: `AI`, `AI_AND_RULES` or `RULES`.

### When the AI fails

| Problem | What happens |
|---|---|
| No API key | the app runs; the rule engine builds every PC |
| Main model busy (503/429) or slower than 25 s | the same question goes to the lite model (`gemini-3.5-flash-lite`, 35 s limit) |
| Main model failed | for the next 5 minutes every call goes straight to the lite model, then the main one is tried again |
| Both models fail | the rule engine builds the PC (section 3.1); the customer's request is given back |
| Bad JSON, cut-off answer, refusal | treated as unavailable: the rule engine builds the PC |
| Every AI build broken, even after the one retry | the rule engine builds the PC |
| Trade-off call fails | the plain-Java optimizer supplies the trade-offs (`RULES`); never an error |
| More than 10 requests in an hour | 429 with the minutes to wait; the page shows "N of 10 left" |

### 3.1 The rule-engine build (when the AI can't answer)

`RuleBasedBuilder` picks a whole PC with plain Java, so `/recommend` never ends in an error page because of
Google. It answers in under a second, and the response says `buildSource: "RULES"` (the page then shows
"ForgeAI's AI wasn't available this time, so our rule engine picked these parts").

For every CPU in stock:

1. **Start cheap**: the cheapest board, RAM (16 GB; 32 GB for editing, streaming and programming), SSD and,
   when the use needs one or the CPU has no integrated graphics, GPU that fit that CPU.
2. **Upgrade step by step**: of the GPU, RAM and storage upgrades that keep the build within budget, take the
   one with the most *weighted* performance points per extra dollar; repeat until nothing fits.
3. **Case, cooler and PSU** are fitted around those parts every time: the cheapest that work with them.

The CPU whose build has the highest weighted score wins. The weights say what matters for each use:

| Use case | CPU | GPU | RAM | Storage |
|---|---|---|---|---|
| Gaming | 2 | 3 | 1 | 1 |
| Editing | 3 | 2 | 2 | 1 |
| Streaming | 3 | 3 | 1 | 1 |
| Programming | 3 | - | 2 | 1 |
| General | 2 | 2 | 1 | 1 |
| Office | the cheapest complete PC, no upgrades | | | |

Every step goes through the same rule engine, and the build may have no warnings. If even the cheapest
build costs more than the budget, it is shown with the usual "costs $X ($Y more)" message. Trade-offs come
from the optimizer only (`RULES`), because asking the AI that just failed would only add waiting.

**`FORGE_AI_MODE=rules`** skips Gemini completely: every recommendation comes from the rule engine at once,
and the app works without internet. Useful when the Gemini free tier is overloaded during a demo.

### Why Gemini

The original plan named the Claude API. Google Gemini was chosen instead because its free tier costs nothing
for a student project. `GeminiBuildAdvisor` is the only class that talks to Google; the services only know the
`BuildAdvisor` interface, so the tests plug in a fake AI (no API calls) and another provider would be one new
class. The prompt text is in `AdvisorPrompt`.

Privacy: Google may use free-tier requests to improve its products, so Gemini receives only the catalog and
the request (budget, use case, wishes, build parts), never a name, email, address or order.

### Typical timings (live, December 2026)

- Check and optimize: about 0.1 s.
- Recommend: 10-80 s (two AI calls: the build, then the trade-offs). The page says "about a minute".
- Rule-engine build: 0.1-0.9 s.

## 4. Saving and sharing builds

Logged-in customers save up to 20 builds (`/api/builds`). A build can be private, shared anonymously
("a FutureTech customer") or shared with first name + last initial; shared builds must be compatible and
complete and appear in the shop under **ForgeAI Models** (`/api/models`), where anyone can add all parts to
the cart or open a copy in the builder.
