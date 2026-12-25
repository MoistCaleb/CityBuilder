# Civilization Builder — Game Design Doc

> Working title: TBD
> Status: concept / pre-prototype. Flesh out design before building.
> Last updated: 2026-12-21

Legend: **[DECIDED]** = locked in · **[PROPOSED]** = current direction, not final · **[OPEN]** = undecided

---

## 1. Elevator pitch

A phone-first town and civilization builder in the vein of **Banished** and **Manor Lords**. The town is its people, across generations. Villagers live, learn trades, marry, age and die, and their families shape how the town grows, what it can produce and who holds power. You play **the town itself**, not a single ruler, and your goal is to keep it thriving across centuries through coups, wars and changing governments.

About 80% town building and economy (Banished, Manor Lords), 20% people and politics (Crusader Kings 3), held together by generations.

## 2. Design pillars [DECIDED]

1. **Organic town growth.** Roads drawn freely; the town takes shape from the people living in it.
2. **Deep production chains.** Raw goods to finished goods, with real depth (GregTech-style ambition).
3. **Villager lives.** Named villagers with families, traits, skills, aging and death.
4. **Diplomacy with other civilizations is a must.** War happens if diplomacy leads there.

## 3. Platform & controls [DECIDED]

- **Phone first** (iPhone). Touch controls are designed in from day one, not ported.
- **Landscape first** [DECIDED]. The main target is the wide inner display of a foldable iPhone; regular iPhones also play in landscape. Layouts (town view, battles, menus) are designed horizontal from the start.
- [DECIDED 2026-12-24, built] **Portrait "check-in" mode** on the folded outer screen or a regular phone held upright: read the chronicle, review notables, answer pending decisions and seasonal summaries, without the full town view.
- **3D with a tilted camera** [DECIDED] (Manor Lords / Banished style): pinch to zoom, two-finger rotate. Drag to draw roads, tap to place buildings, tap villagers to inspect.
  - Reason: one model per building, with seasons, eras, damage and fire handled by shaders. In 2D every state would need separate drawings. Realistic lighting is also far easier in 3D.
- [PROPOSED] Seasons as the main pacing unit, so the game suits short sessions.

### 3.1 Tech [DECIDED: Three.js web app on GitHub Pages; details PROPOSED]
- **Engine: Three.js**, played as a **web app hosted on GitHub Pages** (repo is public, so Pages is free). Chosen over Godot's web export: prior experience, small download, better behavior in iPhone Safari, and easy updates.
- [PROPOSED] **Stack:** TypeScript + Vite. A GitHub Actions workflow builds and publishes to Pages on every push to `main`.
- [PROPOSED] **Simulation separate from rendering:** villagers, economy and politics run in a **Web Worker**; the main thread only draws. Keeps the frame rate smooth as the town grows and makes the simulation testable on its own.
- [PROPOSED] **Rendering for phones:** instanced meshes for villagers and repeated props, simpler models when zoomed out, one sun with shadows, fog and a color-grading pass (13.2).
- [PROPOSED] **Installable web app (PWA):** a manifest + service worker so players **Add to Home Screen** for full-screen play (Safari can't go full-screen otherwise), offline play, and safer storage.
- [PROPOSED] **Saves:** stored in the browser (IndexedDB), plus **export/import to a file**, because Safari can clear website data after a week or so of not visiting.
- [DECIDED 2026-12-24] **Orientation:** opened folded with a saved town, the game skips the title and opens the check-in; with no save it asks to turn sideways. a web page can't force landscape on iPhone, so an upright phone shows the portrait check-in mode (or a "rotate your device" screen until that exists).
- **Device test: passed** (2026-12-21). Grey-box town on the foldable: steady 60 fps with 300, 600 and 1000 villagers, shadows, seasons and snow, both in Safari and as a Home Screen app. Inner display is 951 × 669 pt in landscape (aspect ≈ 1.42, nearly tablet-shaped), so layouts can use more vertical space than a typical phone game. Device details are in `CLAUDE.md`.

## 4. Player role [DECIDED]

- **You play the town, not a family.**
- The ruling seat is a **role** that families compete for. The current ruling family can lose power to another family.
- Losing the ruling family is **not** game over. The goal is keeping the town alive and thriving across centuries.
- This is the main thing that sets the game apart from CK3 (where losing your dynasty ends the game).

## 5. Villagers

### 5.1 What a villager is [PROPOSED]
- Name, age, family, and 1–2 **traits** (e.g. strong, clever, devout, greedy, charming).
- **Skills** that grow with work (ten years of farming makes a good farmer).
- **Needs** that rise as the town develops: food and shelter → variety, faith, status. Unmet needs lower happiness, which slows work and can make people leave.

### 5.2 Generations [DECIDED concept, details PROPOSED]
- Children inherit **traits** from parents and **skills** from whoever they apprentice under.
- **Lineages build up.** A family of smiths three generations deep can make things nobody else can, so families are a resource.
- **Death matters.** A master who dies without an apprentice takes that knowledge with them. Planning who learns from whom is strategy.

#### 5.2.1 Built rules [DECIDED for now, 2026-12-22; tune in playtests]
- **Skills per trade** (baking, milling, farming, woodcutting, building), 0–100. Skill makes work up to 25% faster; baking skill also sets bread quality.
- **Learning:** an apprentice learns while working at their master's side, about 3 skill points a season (Clever 4.5, Steady 3.5, Slow learner 2): **about 6 years from novice to master** (Clever ~4, slow ~9). They can't pass the master; they "graduate" at 16+ once they've caught up. Working next to someone better teaches a little. With nobody better, people teach themselves only to a point (fine bread can't be self-taught at all). Someone who has been taught keeps improving slowly with years of work, so each generation's master can pass the last: **lineages build up**.
- **Family trade:** at 12, children start learning the family trade from a parent or relative who knows it, automatically.
- **Apprentice choices (player):** when the best in a craft is 45+ and has nobody learning, a card offers up to 3 young candidates (or "not yet", asked again next spring).
- **Traits:** each parent trait has a 35% chance to pass on (max 2, no contradictions); otherwise sometimes a random one.
- **Marriage:** unmarried adults 16–35 (widowed to 42) look for a match each spring, never close kin (shared parents or grandparents). Key or pinned people ask the player (up to 3 matches, a match from Eastmere, "let them choose", "not yet"). Otherwise it happens on its own. With no match, men may bring a bride from Eastmere and women may marry away and leave, taking their skills.
- **Who works where [DECIDED, 2026-12-23]: the Work list** (People → Work), Kingdoms and Castles style. One row per job type (healer, gravedigger, builders, farmers, bakers, millers, woodcutters, smiths, smelters, charcoal burners, ore diggers), colored by category (food, wood & iron, services, building) and reordered with ▲▼. The job at the top takes all the workers it wants before the next gets any; within a job, each building gets one worker before any gets a second. Each row shows workers / places.
  - **Idle workplaces let their workers go down the list:** fields lie fallow with ~2 years of wheat in store, mills stop at 150 flour or with no wheat, bakehouses stop with no flour or firewood, woodcutters stop with plenty of wood, the iron chain stops when its good is stocked. Without this, any job near the top took everyone (tested: 1,000 spare wood or 10,000 wheat while the town starved). Jobs are reviewed every morning. Whoever is left tends their gardens.
  - Default order: healer, gravedigger, builders, farmers, bakers, millers, woodcutters, then the iron chain. Each building's "Wanted" +/− still caps its places (0 switches it off).
  - Who fills a job is still the best-skilled person (family trade preferred, builders avoid skilled craftspeople); people keep their job unless someone much better is free.
  - Later, with governments, a lord or guild may override the list, and families may grumble when their trade is ranked low.
- **Laws [DECIDED, 2026-12-22]:** residence and inheritance are policies, set in People → Laws, changeable once a year (family heads lose a little mood when custom changes):
  - *Marriage: whose family?* wife joins husband's family (default) / husband joins wife's family / the couple joins the larger family. Marriages with Eastmere follow it too: whoever joins comes to town, the other leaves.
  - *When a head of family dies:* eldest of the family (default, seniority) / the head's eldest child / the head's eldest son (else the eldest man). The head and heir keep the family house; other couples move out first.
  - Later these hang off the government (8): a lord or council may set them, not the player.
- **Households:** up to 7 people before a house is crowded (worse mood, fewer births). When two married couples share a house, the younger one moves into an empty house. Houses are now buildable (20 wood).
- **Heads of families:** the eldest adult. When a head dies the next eldest takes over; a family with nobody left ends ("The Cobb line has ended"), and its house stands empty. Orphans go to live with relatives.
- **Births and deaths:** married women 18–40 have about a 1-in-5 chance a year; children are often named for a dead grandparent. Old age from 55, rare infant fevers (more in winter), plus hunger and sickness.
- **Knowledge loss:** when the last person skilled in a craft (40+) dies or leaves, the chronicle says so and the season's summary stops a skip.
- **Balance check (headless, 60 years, simple bot player):** 16 → ~58 people over three generations, ~17 apprentice choices, 3 marriage choices and 17 death cards in 60 years.

### 5.3 Making them feel alive on a phone [PROPOSED]
- Tap anyone to see their life: parents, kids, job, mood, one line of what they're thinking.
- **Town chronicle**: a feed of life events ("Mara the baker married Tom from Eastmere." "Old Bren died; his forge sits cold.").
- A few **notable villagers** rise to the top each generation (best smith, troublemaker, natural diplomat), so the player follows stories instead of a spreadsheet.

## 6. Control model [DECIDED: hybrid]

- **Policies run the masses**: laws, job quotas, inheritance rules.
- **Direct control over key people**: notable villagers, heads of important families, diplomatic marriages.
- Reason: direct control where decisions matter, policies for the busywork. Scales to a big town without heavy tapping on a phone.

| Option | Pros | Cons |
|---|---|---|
| Direct control | Plannable lineages; clear cause and effect | Micromanagement at scale; villagers feel like pieces |
| Policy control | Scales; emergent stories; policies are real choices | Can feel passive; failures harder to read; hard to tune |
| **Hybrid (chosen)** | Best of both, CK3-style focus on key people | Needs clear rules for who is "key" (see 6.1) |

### 6.1 Who is "key" [DECIDED]
- **Key status comes from role, not player choice.** A villager is key while they are:
  - **Ruler or claimant** to the ruling seat.
  - **Head of a major family** (top ~4–6 families by wealth/influence).
  - **Notable**: best in their trade, or a standout trait/story (only ironsmith, troublemaker, natural diplomat).
  - **In an active event**: envoy on a mission, marriage candidate in a deal, faction leader.
- When the role ends, they drop back to the masses.
- **Hard cap of ~10 key people**, plus **2 player pin slots** to follow anyone (e.g. a promising kid).
- **Direct control = life decisions, not tasks.** Choose apprenticeships, arrange marriages, appoint envoys and officials, pick sides in a crisis, send someone to the ruins or a neighbor. No job assignment or moving villagers around.
- Reason: fits on one "Notables" screen, a cast the player can remember, and power shifts are visible as people enter and leave the list.
- **Built (2026-12-22):** the **People** panel (tap 👥 in the top bar) lists key people with their roles (heads of the 6 largest families, the best in each craft at 60+, their apprentices, anyone in an open decision or traveling), capped at 10, plus up to 2 pins set from a villager's card. A Families tab shows each family's head, size, houses and best skill. The death of a key or pinned person gets a card (and stops a skip). People in an active event, or pinned, get a marker above their head.

## 7. Time scale [DECIDED: approach and starting numbers; exact values tuned in playtesting]

- Must **not** feel like the game is getting out of hand because time moves too fast.
- **Time slows as the town grows**: early years pass quickly with a few families; later each year takes longer because there's more to manage. Generations still turn over, but pace follows complexity.

### 7.1 Starting numbers
- **Shorter timeline:** the fictional land's eras 1–5 span **~400–500 years** (not a real-world ~1000).
- **Short medieval lives:** adulthood at 14–16, generation ≈ 20 years, old age ~50–60 → **~20–25 generations per run**.
- **Target ~40 hours to the chronicle**, about 1.5–2 hours per generation.
- **Season length [DECIDED after first playtest, 2026-12-21]:** a season is **5 days**; a day is **~1 min at 1×** with a short night, so a season is **~5 min at 1×**, a year ~20 min. Playtest: 2-minute seasons of 2–3 days felt far too short (villagers reached their work and it was already night). Speed buttons up to **8×** (a year ≈ 2.5 min) cover the quiet stretches.
- **Watched years and skipped years [DECIDED, 2026-12-22]:** the 400–500 years at ~20 min a year would be 130–170 hours at 1×, so not every year is played in full. Seasons keep their length for when you watch them; the run fits ~40 hours because most years go by fast:
  - **Watched years (1–2×):** founding, new buildings, crises, wars, key deaths: where full days matter.
  - **Routine years (4–8×):** the town runs itself; you step in when something comes up.
  - **Skip to next event (⏭):** fast-forwards (~60×, a season in ~5 s) until something needs you, then drops back to your speed with a toast saying how far it went. The chronicle keeps the story of the skipped time.
  - Target mix ≈ a quarter of years watched → average ~3–4× → 400–500 years, 20–25 generations, ~40 hours.
- **What stops a skip:** any decision, death, story or crisis card; a season summary that reports trouble (hunger, cold houses, rotted harvest, a broken promise); a goal becoming possible (e.g. enough bread for Eastmere); and early warnings late in a season while there's still time to act (food stores short of what the town eats; not enough firewood before winter). Routine summaries are passed over silently. Later: wars, raids, envoys, fires, notable births and coming-of-age, and player-set alerts ("stop when wood < 20").

### 7.2 Never losing track
- Out of control comes from **missing things**, not raw speed.
- **Auto-pause** on deaths of key people, telegraphed leader actions, crises and diplomatic offers.
- **Seasonal summary card**: what changed, what needs a decision.
- **Tune by decisions, not minutes**: aim for **1–3 meaningful decisions per season**. Seasons feel empty → speed up; crowded → slow down.

## 8. Government

### 8.1 Core idea [DECIDED]
- Government type is **shaped by coups and uprisings**.
- Government type sets **how much power the player (the town) has** vs. the leader.
- Some governments keep power in the ruling family; a **bad ruling family can cause problems itself**.
- Each crisis pushes the town toward certain governments (famine riot → commune; lost war → military rule or puppet state; merchant coup → oligarchy).

### 8.2 Government types [DECIDED: keep all]

| Type | How the leader is chosen / power | Leader agency | Player power | Signature mechanic |
|---|---|---|---|---|
| Chieftain | Strongest or most respected leads | Mid | Mid | Rivals can challenge (duel / trial). **Starting government.** |
| Hereditary lord | Title passes down the ruling family | High | Low | Bad heir = bad era |
| Tyrant | Seized power by force | Very high | Very low | Rules by fear; unrest builds yearly until it breaks |
| Council of elders | Oldest family heads vote | Low | Mid–high | Cautious, slow, stable |
| Guild council | Seats go to the most productive trades | Low | Mid–high | Power follows the economy |
| Merchant oligarchy | Richest families rule | Mid | Mid | Great trade and diplomacy; corruption and bribery |
| Theocracy | High priest leads; faith sets laws | High | Low–mid | Unity and morale; forbidden policies and trades; heretic families |
| Military rule | War captain leads | High | Low | Strong in war; soldiers restless in peace |
| Town assembly | Every household votes | Very low | Highest | Big decisions take a season of debate; popular families swing votes |
| Commune | No ruling family; goods shared | None | High | High morale; strained by shortages and slackers |
| Elected lord | Lord for life, chosen by council | Mid–high | Mid | Lord's stability plus council politics |
| Puppet state | Installed by a stronger neighbor | Outside power | Very low | Must break free; can result from a lost war |

### 8.3 Leader agency [PROPOSED]
- Leaders have an **agenda** based on traits (greedy → taxes; ambitious → war; pious → cathedral that drains stone).
- Leaders act on their own, but big actions are **announced ahead** ("Lord Ashford is considering war with Eastmere").
- The player can push back by spending **influence**: veto, bribe, block, back a rival, or encourage a coup. Each has a cost (e.g. resentment from the blocked family).
- **Three rules so it feels fair, not random:**
  1. **Predictable:** leaders act consistently with their traits.
  2. **Visible:** big actions are telegraphed.
  3. **Answerable:** there is always a counter, even if expensive.

## 9. Unrest & coups [PROPOSED]

### 9.1 Sources of tension
- Unmet needs (hunger, bad housing, no faith or festivals).
- Unfair policies (heavy taxes, inheritance laws that lock families out, rulers favoring kin).
- Rival families with agendas (merchants want low taxes, farmers want grain protected, smiths want war contracts).
- Outside events (lost war, humiliating treaty, bad harvest, a neighbor funding a rival family).

### 9.2 Escalation (telegraphed)
1. **Grumbling**: chronicle entries, complaints when tapping villagers.
2. **Factions form**: families openly back a rival claimant; alignments visible.
3. **Disruption**: strikes, sabotaged workshops, emigration.
4. **Crisis**: coup, riot or election, depending on government.

### 9.3 Player role in a crisis
- The player is the town, so the goal is getting through intact.
- Choose to **back the ruler, back the challenger, or broker a deal**.
- Violent coups burn buildings and kill skilled villagers; peaceful handovers keep the town whole but bring new policies.
- **Aftermath:** losing families may hold grudges for generations, emigrate, or plot a comeback.

## 10. The map remembers [PROPOSED]

- Buildings carry history ("The Ashford forge, built by Bren, run by his family for four generations").
- Streets named after notable villagers; the graveyard grows; old houses are inherited or abandoned.
- Events leave marks on the map ("The Burned Quarter, 1247").
- The town itself becomes the family tree. Zoom out and see the history in the layout.

## 11. Economy & production

### 11.1 Scope [DECIDED]
- Deep production chains are a core pillar.
- **About 50–55 goods** (54 in 11.9; raised from 30–50 to fit silver, jewelry, coin, straw and horses). Depth comes from **quality and knowledge**, not item count.

### 11.2 Who builds what [DECIDED]
- **The player builds most production and lifestyle buildings directly**: mills, ovens, charcoal piles, mines, smelters, book makers, religious buildings, markets, wells, taverns, and so on.
- **Only residential zones are AI-filled.** The player zones them; families build their homes there.
- [PROPOSED] Each residential plot includes a small family backyard (garden, pen, or cottage workshop) chosen by the family based on its trade. Everything bigger is player-built.
- **Where families settle is nudged by**: what production is nearby, what the family is good at, and what the family needs.
  - [PROPOSED] Examples: a baking family settles near the mill and ovens; a devout family near the church; a poor family wherever land is cheapest; families avoid noisy or smoky production (charcoal piles, smelters) unless their trade needs it.
  - [PROPOSED] The player shapes neighborhoods indirectly by where production buildings go (build a mill and millers/bakers cluster around it).
- **Powerful, influential families can displace weaker families** and take their land for their own needs.

### 11.3 Knowledge lives in people [PROPOSED]
- The town can only make what someone knows how to make. If the only iron smelter dies without an apprentice, iron stops.
- Knowledge sources:
  - **Teaching**: masters pass skills to apprentices (generations system).
  - **Ruins**: salvage expeditions and scholars rediscover lost techniques (stonework, aqueducts, better metalwork).
  - **Neighbors**: trade, marriage, or stealing a craftsman.
- **Writing it down** (monasteries, scriptoriums in later eras) protects knowledge from dying with people; a big unlock, and a big loss if the monastery burns.

### 11.4 Skill sets quality [PROPOSED]
- Quality tiers: crude → fine → masterwork.
- Quality affects tool durability, how well needs are satisfied, and trade value / diplomatic impression.

### 11.5 Chains by branch [PROPOSED] (full list in 11.9)
- **Food:** grain → flour → bread; later ovens, mills, brewing, preserved food for winter and war.
- **Building:** wood → planks; stone → cut stone; rediscovered mortar and arches.
- **Metal:** bog iron → crude tools; charcoal → better iron; steel, specialized tools and weapons.
- **Cloth:** wool → yarn → cloth → dyed cloth, fine clothes (status needs).
- **Faith & luxury:** wax, parchment, glass, books, relics (late-game needs, diplomacy).
- **Input choices (GregTech flavor):** charcoal vs coal, water mill vs animal mill, each with different costs and requirements.

### 11.6 Logistics [PROPOSED]
- No conveyor belts. Villagers carry goods on foot (Banished-style).
- **Distance matters**: a mill far from the fields slows everything. Ties production to town layout.
- Storehouses, carts, later roads and markets reduce the burden.

### 11.7 Production is power [PROPOSED]
- Early: family backyard workshops (cottage industry). Later: large shared workshops and guilds.
- Families controlling a key chain gain political weight (votes under a guild council; leverage like strikes).

### 11.8 Land & displacement [PROPOSED]
- Land is a family resource: plot size and location shape what a family can build.
- **How displacement can happen** (depends on government):
  - **Buy out**: rich family pays a struggling family to leave.
  - **Debt**: a family in debt forfeits land to its creditor.
  - **Legal seizure**: ruler or council grants land to a favored family.
  - **Force**: under weak law or tyranny, a family just takes it.
- **Consequences**: displaced families become resentful (unrest fuel), move to worse land, emigrate, or join a rival faction. Grudges persist across generations.
- **Player levers**: land laws (protect smallholders vs. allow free sale), ruling on disputes, reserving zones.
- **On the map**: neighborhoods visibly change hands; a powerful family's compound grows over the years. Feeds "the map remembers."

### 11.9 Goods & buildings [DECIDED]

**54 goods.** Era = when the good first appears (see 13.1). "Backyard" = can be made at home in a family's backyard (see 11.9.1); "—" = player-built only.

#### Raw & extracted (8)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Wood | 1 | Trees | — | Woodcutter's camp; Forester (replants) | Firewood, charcoal, planks, tools, construction |
| Stone | 1 | Quarry; ruins | — | Quarry; Ruin salvage camp | Construction, cut stone, mortar |
| Clay | 1 | Clay banks | — | Clay pit | Pottery, bricks & tiles |
| Iron ore | 1 | Bog (anywhere wet, slow); hills (era 3) | — | Bog iron diggings; Iron mine (3) | Iron |
| Salt | 2 | Salt spring or coast (map-dependent), or trade | — | Salt works | Preserved food, cheese |
| Silver | 2 | Hills (map-dependent); ruins; trade | — | Silver mine; Ruin salvage camp | Coin, jewelry |
| Sand | 3 | Riverbanks | — | Sand pit | Mortar, glass |
| Coal | 4 | Hills | — | Coal mine | Fuel (alternative to charcoal) |

#### Farm, animals & wild (12)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Grain | 1 | Fields | — | Farm field | Flour, ale |
| Straw | 1 | Byproduct of grain harvest | — | Farm field | Thatch roofs, bedding, animal fodder |
| Vegetables | 1 | Gardens; foraging | Garden | Forager's hut; Market garden | Food (variety) |
| Livestock | 1 | Animals | Pen (pigs, goats, a few sheep) | Pasture | Meat & hides (via butcher), wool, cheese |
| Wool | 1 | Sheep | Pen | Pasture | Yarn |
| Meat | 1 | Game; livestock | — | Hunter's lodge; Butcher | Food, preserved food |
| Hides | 1 | Game; livestock | — | Hunter's lodge; Butcher | Leather, parchment |
| Fish | 1 | Rivers, lakes, coast | — | Fishing hut | Food, preserved food |
| Flax | 2 | Fields | Garden (small) | Flax field | Yarn (alternative to wool) |
| Honey | 2 | Bees | Garden (hives) | Apiary | Food (variety), medicine, mead (ale variant) |
| Wax | 2 | Bees | Garden (hives) | Apiary | Candles |
| Horses | 3 | Breeding stock + grain/straw fodder | — | Stud farm; Stables | Cavalry, horse carts (faster hauling), plowing, faster envoys |

#### Food & drink (5)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Flour | 1 | Grain | Hand quern | Animal mill (2); Water mill (3); Windmill (4) | Bread |
| Bread | 1 | Flour + firewood | Home oven | Bakehouse | Food |
| Cheese | 2 | Livestock (milk) + salt | Pen + dairy | Dairy | Food that keeps through winter |
| Ale | 2 | Grain (or honey for mead) | Home brewing | Brewery; served at Tavern | Leisure, festivals |
| Preserved food | 2 | Meat/fish + salt (salting) or firewood (smoking) | Smoking rack | Smokehouse; Salting house | Winter stores, armies, trade |

#### Fuel & building materials (6)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Firewood | 1 | Wood | — | Woodcutter's camp | Warmth, ovens, kilns |
| Charcoal | 1 | Wood | — | Charcoal pile | Smelting, smithing |
| Planks | 2 | Wood | — | Sawpit; Water sawmill (4) | Better houses, furniture, carts |
| Cut stone | 3 | Stone + **masonry knowledge** | — | Stonemason's yard | Stone buildings, walls, churches |
| Bricks & tiles | 3 | Clay + fuel | — | Brick kiln | Fireproof roofs and walls |
| Mortar | 3 | Stone + sand + fuel + **mortar knowledge** | — | Lime kiln | Stone buildings, arches, aqueducts |

#### Metal & military (6)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Iron | 1 | Iron ore + charcoal (or coal) | — | Bloomery | Tools, weapons, armor, carts |
| Tools | 1 | Iron + wood | Cottage forge | Smithy | Every worker; quality sets durability and work speed |
| Weapons | 1 | Iron/steel + wood (bows: wood only) | Cottage forge | Weaponsmith; Bowyer | Soldiers |
| Carts | 2 | Planks + iron | — | Wheelwright | Haulers, storehouses, trade caravans |
| Armor | 3 | Iron/steel + leather | — | Armorer | Soldiers |
| Steel | 4 | Iron + charcoal + **steel knowledge** | — | Finery forge | Best tools, weapons, armor |

#### Money & precious goods (2)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Coin | 2 | Silver | — | Mint | Money (11.10). Before a mint exists, silver by weight is used. |
| Jewelry | 3 | Silver (+ glass beads later) | Goldsmith's bench | Goldsmith | Status, dowries, diplomatic gifts, stored wealth |

#### Textiles & leather (5)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Yarn | 1 | Wool or flax | Spinning wheel | Spinning house | Cloth |
| Cloth | 1 | Yarn | Loom | Weaving hall | Clothing, trade |
| Clothing | 1 | Cloth, dyed cloth or leather | Tailor's corner | Tailor | Warmth; **fine clothes = fine/masterwork clothing from dyed cloth** (status) |
| Leather | 2 | Hides + water | — | Tannery | Clothing, armor, harness |
| Dyed cloth | 3 | Cloth + dye plants (grown on site) | — | Dye works | Fine clothes, banners, vestments |

#### Household, faith, knowledge & luxury (8)
| Good | Era | Made from | Backyard | Player building | Used for |
|---|---|---|---|---|---|
| Pottery | 1 | Clay + firewood | Small kiln | Potter's workshop | Household need; storage (less spoilage) |
| Candles | 2 | Wax | Chandler's bench | Chandlery | Faith (church services), status, scriptorium light |
| Medicine | 2 | Herbs (grown on site) + honey | Herb garden | Apothecary (3) | Sickness, longer lives, plague (era 5) |
| Parchment | 2 | Hides | — | Parchment maker | Books, charters, treaties |
| Relics | 2 | Found in ruins, gifted, or won (not made) | — | Ruin salvage camp; housed in Church | Faith, pilgrims, diplomacy |
| Furniture | 3 | Planks | Carpenter's bench | Carpenter's workshop | Housing comfort, status |
| Books | 3 | Parchment + candles + scribe + **writing knowledge** | — | Scriptorium (monastery) | Preserve knowledge, faster teaching, status, diplomacy |
| Glass | 4 | Sand + fuel + **glass knowledge** | — | Glassworks | Cathedral windows, status |

#### Trade-only (2)
| Good | Era | Made from | Player building | Used for |
|---|---|---|---|---|
| Wine | 3 | Neighbors only | Market; Trading post | Status, faith (mass), festivals |
| Spices | 4 | Long-distance trade only | Market; Trading post | Status, food variety |

Trade-only goods give diplomacy a reason to exist: some things the town can never make itself.

#### 11.9.1 Home + workshop (backyard) rules
- Each residential plot gets **one backyard: garden, pen, or cottage workshop**, chosen by the family based on its trade. The player can nudge this with influence.
- A backyard is **run by one family**: small output (about a third of a player building), no upgrades.
- **Quality comes from the family's skill**, so a master smith's cottage forge can make masterwork tools. This is where lineages live ("the Ashford forge").
- **Big, dangerous or shared work is player-built only**: mining, smelting, brick and lime kilns, mills beyond the hand quern, tanning, dyeing, glass, the scriptorium.
- Early game runs mostly on backyards; player buildings take over volume later (11.7). Families who run a key player building gain political weight.

**Built: backyards [DECIDED 2026-12-24]** (src/sim/yards.ts)
- Every house keeps its kitchen garden; the far end of it becomes the family's **yard**, by the trade most of its adults are skilled in (the family's trade if none): farming → **pen** (hens, a pig: eggs and cheese eaten like vegetables), baking → **home oven** (the town's flour → bread at the bakehouse's rate, the family's quality), smithing → **cottage forge** (a tool every four jobs from the town's iron), milling → **brewing shed**, healing → **herb plot**, building → **joiner's bench** (these three make more and better home wares), woodcutting → **chopping block** (firewood), anyone else → a bigger vegetable garden. Drawn behind the house; the house panel says what it is and who keeps it.
- **Who works it:** the family's gardeners (the old, adults without a job) all day, and every adult does **one chore on the way home at dusk**. So a busy town still runs its yards, a little.
- **Pay:** the store pays the family about a third of the plain price for the bread, tools and firewood its yard puts in (net of flour and iron), from silver it can spare, at the season's end. Fine bread and good tools from a yard are sold at the family's market stall like any others: this is how a master's skill becomes the family's wealth ("the Ashford forge").

#### 11.9.2 Quality rules
- Raw goods have no quality. Crafted goods are crude, fine or masterwork.
- **Output quality = the worker's skill, capped at one tier above the worst input** (raw inputs count as fine). Crude flour can't make masterwork bread, so quality runs through the whole chain.
- **Tools multiply everything**: tool quality affects every worker's speed, which makes the smith lineage the most important family in most towns.

#### 11.9.3 Input choices (GregTech flavor)
| Choice | Options | Trade-off |
|---|---|---|
| Milling | Hand quern → animal mill → water mill → windmill | Cheap and anywhere vs. fast but needs livestock, river or knowledge |
| Smelting fuel | Charcoal vs. coal | Charcoal eats forests; coal is cheaper later but smoky (unrest nearby) and gives worse iron without extra knowledge |
| Fiber | Wool vs. flax | Wool needs pasture land; flax needs fields and more processing |
| Preserving | Salting vs. smoking | Salt is map-dependent or imported (diplomacy); smoking burns firewood |
| Stone | Quarry vs. ruin salvage | Salvage is fast and may turn up relics or knowledge, but runs out |
| Iron ore | Bog diggings vs. mine | Bog works anywhere wet but is slow; mines need hills and era 3 |
| Planks | Sawpit vs. water sawmill | Labor-heavy vs. needs a river and knowledge |
| Roofing | Straw thatch vs. bricks & tiles | Thatch is cheap and early but catches fire easily (11.11) |
| Hauling | On foot → hand carts → horse carts | Each step faster, but costs carts, horses and fodder |

#### 11.9.4 Rediscovered knowledge gates
Learned from the ruins, neighbors or captives (11.3): **cut stone (masonry), mortar, water mill, steel, glass, writing (books)**. Losing every holder of one stops that good, unless it's been written down.

#### 11.9.5 Nuisance buildings
Families avoid living near these unless their trade needs it (11.2):
- **Smoky:** charcoal pile, bloomery, brick kiln, lime kiln, coal mine, glassworks.
- **Noisy:** smithy, weaponsmith, stonemason's yard, sawmill.
- **Smelly:** tannery, butcher, dye works.

#### 11.9.6 Needs → goods
| Need | Goods |
|---|---|
| Food | Any food; **variety** = 3+ types (bread, vegetables, meat/fish, cheese, honey, preserved food) |
| Shelter & warmth | Housing materials, firewood, clothing |
| Work | Tools |
| Health | Medicine |
| Leisure | Ale (tavern, festivals) |
| Faith | Candles, relics, wine (later) |
| Status | Fine clothes, furniture, jewelry, pottery (fine+), glass, books, wine, spices |

Some needs are met by **services** rather than goods (water, safety, burial, learning): see 11.11.

#### 11.9.2 Built: the tools chain [2026-12-22]
- **Every worker (14+) carries a tool:** crude, fine or masterwork. Work speed: no tool 0.75×, crude 1×, fine 1.12×, masterwork 1.25× (multiplied with the skill factor). Tools wear with work and break after about 1½ / 2½ / 4 years. A worker without one fetches the best spare from the storehouse. Top bar: ⚒ spare tools.
- **Chain:** bog iron diggings → ore; charcoal pile: 4 wood → 4 charcoal (slow, outdoors); bloomery: 4 ore + 3 charcoal → 2 iron; smithy: 2 iron + 1 wood → 1 tool, quality from smithing skill. Each stops when the store has enough (30 ore, 24 charcoal, 12 iron, spare tools ≈ a third of the workers); the charcoal burner leaves wood for the ovens and winter.
- **Smithing past crude must be taught** (like fine bread): Godric starts at smithing 30; fine tools need a better smith, or come from Eastmere (its tools reward is now a cart of 12 fine tools).
- Without the chain, the starting tools run out in about 5–8 years and everyone works slowly.

### 11.10 Money

#### 11.10.1 Core [DECIDED]
- **Families have money.** Wealth is real and separate per family; it drives oligarchies, land buyouts, debt and bribery.

#### 11.10.2 How it works [DECIDED]
- **Two currencies, two jobs:** **influence** is the player's political voice (11A); **coin** is the economy's money (families and the town treasury). They don't convert directly.
- **Money is physical.** Early on, silver by weight; once a **mint** exists (era 2–3), coin. Coin sits in the treasury and in family homes, so it can be stolen, looted in war or carried off by emigrating families.
- **Families earn** by selling backyard surplus at the market, wages from working player buildings, and rent from land they own.
- **Families spend** on needs and luxuries at the market, land, dowries, bribes and paying off debt.
- **Family wealth tiers** (poor, comfortable, rich) set where families can settle, which status needs they have, and their political weight (merchant oligarchy seats go to the richest).
- **Town treasury:** filled by taxes (rate set by policy or the leader). Pays wages for workers in player buildings and services, soldiers, trade with neighbors, tribute and ransoms. An empty treasury means unpaid workers: unrest, strikes, emigration.
- **Who controls the treasury follows the government's "player power" column (8.2):** under an assembly or commune the player spends it; under a lord or tyrant the leader does, and a greedy leader skims.
- **Building:** the player still builds with **materials and labor** (Banished-style), not coin. Coin pays for people, not bricks.
- **Prices:** simple supply and demand at the market. Shortages raise prices, which hurts poor families first (unrest fuel).
- **Debt** (11.8): families borrow from rich families; failing to pay forfeits land. Moneylending is how merchant families rise.

#### 11.10.3 First build: wages, prices and the treasury [DECIDED, 2026-12-22]
Goal: make family wealth real with the smallest change to how the town already works (one shared storehouse, Banished-style), and keep it readable on a phone.

**Core model: wages for work, prices for what you consume.**
- **Silver** is the unit (shown as ◎), "silver by weight" until a mint exists (era 2–3, coin). It is physical: it sits in the **treasury** (the storehouse's till) and in **family purses**.
- **The storehouse is the market** for now. Goods stay shared and carried on foot exactly as today; money only records who paid whom. A **Market** building (era 2) later adds stalls, family traders, fairs and a magnet for merchant families.
- **Wages:** at the end of each season the treasury pays every worker in a player building or field a wage, set by the **Wages law** (low / fair / generous). Skill raises pay: a master earns about twice a novice (wage × (0.6 + skill/100)). Apprentices earn a third. Children, the old and idle gardeners earn nothing.
- **Families pay for what they consume**, into the treasury, at market prices: food each season, firewood each winter, a new tool when one breaks.
- **Who eats what:** the richest families buy the best bread first; poor families get crude bread and vegetables. A family that can't pay is helped by **Poor relief** (law: the treasury pays) or, without it, eats less and goes hungry. Hunger stays the visible signal; the summary card says *why* ("the Thornes couldn't afford bread").
- **Prices** follow stock: price = base × (what the town needs ÷ what's in store), held between ½× and 3× base, smoothed season to season. A bad harvest makes bread dear, which hurts poor families first (unrest fuel, 9.1). Base prices (starting values to tune): crude bread 1, fine 2, masterwork 4, vegetables 1, firewood 1 per 2 wood, tools 8 / 16 / 30.
- **Taxes:** a **Hearth tax** law (none / low / high) charges each household per year. Together with what families pay for food and firewood, it has to cover wages, or the treasury runs dry.
- **Empty treasury:** wages are paid in part, unpaid workers get a mood penalty and the chronicle says so; two seasons unpaid → workers may refuse to work (a strike: buildings stop until paid) or a family leaves town with its silver. These are the first unrest hooks for 9.

**Market days: piece rates, and how families get rich [DECIDED]**
- Wages alone keep everyone about level. **Families build wealth by selling what they make themselves**, at piece rates, on **market day** (the last day of each season, at the storehouse square; the Market building, era 2, adds more market days and stalls).
- What a family makes itself: **garden vegetables** now (each house's garden output is the family's, not the town's), and later everything from **backyards** (11.9.1: cottage forge, home oven, brewing, spinning, pens), hunting and foraging.
- On market day the treasury buys the family's goods at the current price (the town is the buyer until a Market exists; with a Market, families sell to each other: see Market day and stalls below. Eastmere traders: see below).
- This is the road to power: a family with a skilled backyard trade grows rich, and wealth becomes influence and seats (8.2, 11A).

**Market day and stalls [DECIDED 2026-12-24, built]** (src/sim/market.ts)
- **Market** building (10×8, 12 wood, no workers; unlocks at **Village**, Food & stores group): a gravelled square round a stone market cross with six stall frames. On market day (the last day of each season, dawn to dusk) the stalls are dressed with striped awnings, trestles and goods; the rest of the season they stand bare. Doesn't burn.
- **With a market, families sell to each other instead of to the treasury.** Goods still sit in the shared store and are carried on foot; the market only decides who is paid:
  - **Garden vegetables:** what families pay the store for vegetables goes to the families who grew them. Vegetables nobody bought go to the store at half the going price, from silver it can spare (the old "treasury buys" rule, cheaper).
  - **Fine bread and good tools:** 40% of what a buyer pays above the plain price goes to the families of the baker or smith who made them (the oven, forge, flour and iron are the town's). A master's skill becomes the family's wealth.
  - **Home wares** by the family's best trade (cakes and ale, nails and knives, baskets and kindling, salves…): made by the family's gardeners, 0.09 per garden job × (0.5 + best skill/100), up to 12 held; half of what's unsold keeps. Families buy them with their comfort spending (10% of silver above 15 ◎ a head) plus household goods (0.4 ◎ a head when they hold over 3 ◎ a head). The price floats between ½× and 2½× with what's spent against what's offered; what isn't spent on wares buys goods from away (half leaks out of town) as before.
- **Market toll** law (Village): none / low 10% (default) / high 25% of every stall sale to the treasury. The families who sell resent a high toll; the rich like none.
- **Market day in town:** stalls go to the six families with most to sell; one of each keeps the stall (a gardener, else the head) and stands behind it all day; gardeners (80%), children (50%) and workers (20% each errand) come to browse. A "Market day: N stalls up" bubble in the morning; the first one goes in the chronicle.
- **Shown:** the Market panel (next market day, who has goods ready, last takings, toll, wares price with "dear: room for more stalls" / "cheap: more on offer"), a Market day block in the Money tab, a market-day note in the season recap. **Village → Town** now also needs "Hold a market day".
- **Eastmere traders at the market [DECIDED 2026-12-24, built]:** on market morning, if Eastmere's opinion is 15 or more, traders come: one per 30 opinion, one more with 4+ stalls, at most 3 (a covered wagon with a purple tilt on the square). Each brings 10 ◎. They **bid for home wares alongside the town** (raising the price for the makers) and buy **surplus vegetables** above a reserve (2 a head, 5 in autumn with winter coming), carrying them off. What they pay is **silver from outside**: it counts toward the town's outside-silver aim, and the toll applies. Each market they come to warms Eastmere by ½ (not past 60 by trade alone). Test (opinion 40): 5–25 ◎ a season from traders.
- Balance (test save, 2 years): sales 35–75 ◎ a season, toll 3–6 ◎; makers' families (bakers) end richer than without a market, treasury about level.

**Where silver comes from and goes**
- **Start:** treasury ~150 ◎, families 20–60 ◎ each (the Ashfords, master bakers, are richest).
- **Eastmere trade brings silver in and out:** sell surplus bread, tools, flour; buy wheat, iron, tools, later goods the town can't make. A simple **Trade** sheet in the Eastmere panel: rows of goods with their price, buy/sell steps of 10, and a trader (a villager) who carries the goods on foot (as the bread envoy does now). Eastmere's opinion moves their prices a little. Requests (fine bread) are still gifts for favors, not sales.
- **Later:** silver mines and ruin salvage (11.9), tribute, ransoms, a mint.

**Wealth and families**
- **Wealth tier** per family, by silver per member: **poor** (< 5), **comfortable**, **rich** (> 30). Shown in the Families tab and on family members' cards.
- Effects now: richer families eat better bread (mood); poor families lose mood and have fewer children; a rich family's head becomes a key person ("Richest family"). Later: status needs, settling, votes in an oligarchy (8.2), buyouts and debt (11.8).
- **Inheritance of silver:** the purse stays with the family (it belongs to the family, not the person). A daughter marrying out may take a **dowry** (law later; custom now: 10% of the family purse goes with her).
- **Moneylending and debt between families:** not in the first build (needs land, 11.8).

**Player controls (People → Laws, renamed "Laws & Treasury")**
- Wages: low / fair / generous. Hearth tax: none / low / high. Poor relief: yes / no.
- These follow the government (8.2) later: under a lord or tyrant the leader sets them; a greedy leader skims the treasury.
- Laws change once a year (as now).

**What the player sees**
- Top bar: treasury ◎ (red when it can't cover next season's wages).
- Season summary: one line "Treasury +18 (wages −92, food & firewood +84, taxes +26)" and who couldn't pay.
- Storehouse card: today's prices with ↑/↓ arrows.
- Families tab: silver, tier chip, last season's income − spending. Villager card: their wage.
- The skip-ahead stops when the treasury can't pay wages next season.

**Balance targets:** a working adult earns enough to feed about 1½ people at normal prices, so a couple with three children is tight, a master's family is comfortable, and a family of old people or orphans is poor. With fair wages and a low hearth tax, the treasury roughly breaks even; trade surplus is what makes the town richer.

**Build plan (parallel work, same pattern as before):**
1. Lead: contract (types for purses, treasury, prices, laws, trade orders), UI (top bar, Laws & Treasury tab, Families wealth, summary line, storehouse prices), integration and balance.
2. Agent A: `src/sim/economy.ts`: wages, prices, family purchases and food allocation by wealth, taxes, poor relief, empty-treasury consequences, wealth tiers.
3. Agent B: `src/sim/trade.ts` + its UI: Eastmere trade sheet, prices by opinion, trader trips.

**Decided with Caleb (2026-12-22):** wages for work in town buildings, piece rates for what families make themselves on market day; poor relief on by default; the player sets wages and taxes from the start, moving to the leader as governments arrive.

**Built (2026-12-23):**
- Silver only moves between the treasury and family purses (fixed money supply); trade with Eastmere is the only way more comes in or goes out. Start: treasury 200 ◎; purses Ashford 64, others 22–35.
- Wages: low 9 / fair 13 / generous 18 ◎ per full season at skill 40, × (0.6 + skill/100); apprentices a third. Hearth tax collected at the end of spring: none 0 / low 5 / high 12 per household.
- Eating: richer families pick better bread first; families pay at market prices; poor relief feeds families who can't pay (booked as food sold and relief given, so it costs the treasury no cash; without it towns go hungry and shrink).
- Market day: families sell their garden vegetables to the treasury (only from silver above next season's wages), and families spend 10% of savings above 15 ◎ a head on comforts, so silver doesn't pile up in purses.
- Unpaid wages (< 90% paid): mood −10; after 2 seasons half of one trade's unpaid workers strike for a season; a poor family may leave town with its silver (at most one a year). A family line that dies out leaves its silver to the town.
- Wealth tiers by silver per member (poor < 5, rich > 30): rich +4 mood and ×1.1 births, poor −6 and ×0.6; the head of the richest (rich) family is a key person.
- Trade (Eastmere panel → Trade): standing buy/sell orders in steps of 10 (max ±60 a good); a trader walks up to 40 units each way per trip, a day between trips; Eastmere pays 0.75× and charges 1.3× the market price at opinion 25, 0.85×/1.15× at 80+; each trip +1 opinion (to 75). Eastmere won't sell wood or fine goods, won't buy ore. Purchases never spend next season's wages.
- UI: ◎ treasury in the top bar (red when it can't cover next season's wages); storehouse card shows prices with ↑/↓; Families tab shows silver, tier and last season's net; villager card shows last season's wage; Laws tab adds Wages, Hearth tax and Poor relief. Skip-ahead stops when the treasury can't cover wages.
- Balance (30-year bot runs, default laws): towns of 19–25, treasury 70–180 ◎, no unpaid seasons.
- **Silver is mined [DECIDED, 2026-12-23]:** a Silver mine (Wood & iron, 25 wood, 2 miners) digs silver ore (3 a dig, fewer as the vein runs low) and refines it at the mine's hearth: 6 ore + 2 charcoal → 2 ◎ straight into the treasury (ledger "silver mined"). Each vein holds 600 ore (~200 ◎), then the mine is worked out and a new one is needed. Mining and Eastmere trade are the only ways the town's silver grows. Later: veins as map features in the hills; a mint (era 2–3) turns silver into coin.
- **Poor relief has a real cost [DECIDED, 2026-12-23]:** besides feeding families who can't pay, the treasury pays every poor family alms of 1.5 ◎ a head each season (ledger "poor relief"). Without relief, the store sells food on credit down to −6 ◎ a head (purses can go negative, repaid from wages); after that, they go hungry. Without relief, silver used to drain from families into the treasury and towns declined slowly; fixed by the pay rise below.
- **Wealth into power, first slice [DECIDED, built 2026-12-23]** (src/sim/power.ts):
  - **Standing** per family = ¼ of its silver + skilled adults (skilled +2, master +6) + 1.5 per member + renown.
  - **Council:** the ruling family plus the next two by standing. Laws tab shows each seat's ▲/▼ reaction to every option (by tier: the rich like low tax and no relief, the poor want relief and fair wages; a law change moves council favor ±20, the ruler's ×1.5). Favor (−50..50, fades 20%/season) adds ±10 mood to the family.
  - **Feasts and gifts:** in autumn a family with silver to spare (> 20 + 6 a head) may hold a harvest feast (town mood +4) or give silver to the treasury; both earn renown (fades 3%/season). The silver goes to the treasury, so the money supply is kept.
  - **Ruling family:** the top family by standing; a rival must stand 15% higher at year's end to take over (chronicle). 30-year bot runs: leadership changes 1–3 times.
- **Wages rebalanced [DECIDED, 2026-12-23]:** take-home for a skilled worker ≈ low 11 (one adult), fair 16 (an adult and a child), generous 21 (an adult and two children). Pay by skill: novice 80%, skilled ~100%, master ~135%. Poverty comes from big families, unskilled workers, lost breadwinners and dear bread.
- **Shortage staffing:** when bread or firewood runs low, each working bakehouse (and mill, if flour is short) and woodcutter gets one worker before the Work list, so fields can't take everyone while the town starves.
- **The commons and unrest [DECIDED, built 2026-12-23]** (src/sim/unrest.ts), first slice of section 9:
  - **The commons** = families with no council seat. The Laws tab shows their reaction (✊ Commons ▲▼) and an unrest bar; ✊ in the top bar when they grumble.
  - **Unrest (0–100)** rises from hunger, poverty, laws they resent, unpaid wages, the richest far above the rest, and low spirits; it falls 5 a season (more with poor relief or a feast).
  - **Escalation:** 25 grumbling (chronicle) → 45 petition card (grant their law or alms, or refuse) → 65 strike (commons workers down tools for a season) → 85 uprising card: back the commons (the rulers fall, half their silver is shared out, the commons' leading family takes the seat), back the rulers (put down, someone hurt, lasting hatred) or broker a deal (treasury pays). At most one rising every two years; a petition and a strike at most once a year each.
  - Bot runs: well-run towns stay calm; a town with no relief that refuses every petition sees strikes and 2–4 risings in 30 years.
- **New families [DECIDED, built 2026-12-23]** (src/sim/lineage.ts):
  - **Branches:** each spring a family of 8+ living members may put out a branch: a married couple (not the head or heir) already in a house of their own takes a new surname and ~60% of their share of the family silver, and remembers its parent family (`branchOf`, for alliances later). One a year.
  - **Newcomers:** each spring, if a house stands empty and the town is content (mood ≥ 50, nobody hungry, the commons not petitioning), a family from the road may settle (40%): a couple with a trade and some skill, up to two children, 10–35 ◎.
  - At most 9 living families. Bot runs (30 years): 8–9 families and 28–53 people, where before towns shrank to 3–5 families.
- **Marriage ties [DECIDED, built 2026-12-23]** (src/sim/kinship.ts):
  - **Dowry:** the joining spouse's family sends 15% of its purse (max 30 ◎) to the family they join; shown on the marriage card.
  - **Like marries like:** matchmaking prefers families of the same class (poor / comfortable / rich); cross-class matches still happen and the card says so.
  - **Ties (−100..100)** between families: a marriage +45 (one marriage = allies at ≥ 40), a branch starts at +60 with its parent; a rising the commons win −60 (rulers vs. the rising's leader), a rising crushed −25 with each commons family, losing the seat to a non-ally −20. Feud at ≤ −40. Ties fade 5% a year.
  - **Effects:** influence = standing + ¼ of allies' standing decides the ruling seat (marrying well is a road to power); feuding families won't marry; a family ruled by its feud enemy −4 mood. Families tab lists allies and feuds.
- **Houses and rent [DECIDED, built 2026-12-23]** (src/sim/property.ts):
  - Houses have an owner: the founding families own their homes; houses the player builds belong to the town. A line that ends leaves its houses to the town.
  - Tenants pay 2 ◎ a season to the owner (the treasury for town houses; ledger "rent").
  - In autumn a family with silver to spare (45 ◎ plus 15 + 5 a head left over) may buy its own house from the town, or, owning its home, buy another town house to let and become a landlord. One sale a year.
  - Each house owned adds 5 standing. Commons families paying rent to council families feeds unrest ("rent to the rich").
  - House card shows owner and rent; Families tab shows houses owned and let.
- **Ambitions and requests [DECIDED, built 2026-12-23]** (src/sim/ambitions.ts):
  - Each family cares for **silver, a say in the town, its craft or its kin**, from its head's traits (Shrewd/Hardworking → silver; Stubborn/Charming → power; Clever/Steady/Strong/Gruff → craft; Kind/Cheerful/Devout/Frail → kin), else from its wealth. Silver-minded families save (no feasts) and buy houses more readily; power-minded ones feast more; kin-minded ones prefer feasts to gifts.
  - Each spring (60%) one family may bring a **request card**: a healer's hut (someone sick), a well near their house, a new house (crowded), another building for their trade (craft), a lower tax or fair wages (silver/power), poor relief (kin). Promise or refuse: a kept promise (within 2 years) +20 favor and some renown; a refusal −10; a broken promise −25 and a chronicle line. Families tab shows ambition and open promises.
- **Apprentice fees and loans [DECIDED, built 2026-12-23]** (src/sim/finance.ts):
  - A family whose child learns from another family's master pays that family 2 ◎ a season.
  - A family with under 2 ◎ a head may borrow (up to 30 ◎, 6 a head) from the family best able to lend; 5% interest a season; repaid from half of what it can spare. Six seasons unpaid: the lender takes a house the debtor owns, or writes it off, and the families feud (−45). Debts die with either line. Lending adds standing (15% of what is owed); commons owing council families feeds unrest ("debts to the rich").
- **Care inside the family [DECIDED, built 2026-12-23]** (src/sim/care.ts):
  - Elders **retire at 64** (unless still teaching an apprentice) and tend the family garden; the family purse feeds them. Card: "Retired (tends the garden)".
  - Each spring, a household with **nobody of working age** (widow with young children, old people alone) moves in with relatives who have room and an earner: the family's other houses first, then kin families. Orphans already go to relatives (tidyHouseholds).
  - **Kin care:** a family with no earner and under 4 ◎ a head is helped by its kin families (allies, parent/branch families, families its members were born or married into) before it borrows or needs relief.
  - With this the family list from 2026-12-23 is done: new families, marriage ties, houses and rent, ambitions and requests, apprentice fees and loans, family care.
- **Government and influence, first slice [DECIDED, built 2026-12-23]** (src/sim/gov.ts). Four of the twelve types in 8.2:
  - **Chieftain** (start): the strongest family (by influence) leads; a rival 15% stronger at year's end takes the seat. The ruler proposes a law that suits it (30% each spring). Law change 10 ✦, veto 10 ✦.
  - **Hereditary lord:** a chieftain family ≥ 1.6× the next, after 5 years in the seat, may claim a title (card: allow / oppose 20 ✦ / call a council 50 ✦). The seat is inherited, not won; the lord proposes laws (70%) and takes 4% of the treasury a season; families outside the lord's −2 mood. Law change 25 ✦, veto 25 ✦; influence earned at half rate. If the line ends, back to chieftain.
  - **Council of elders:** the council votes on each law; a law most seats favor passes free, else 15 ✦ to sway. No proposals. Reached by calling a council (50 ✦, from chieftain or lord) or when a commune breaks.
  - **Commune:** no ruling family, every family votes (law passes free with a majority, else 8 ✦), no rent, loans or house sales, +4 mood, influence earned ×1.5. Three hungry seasons in a row and it breaks into a council of elders. Reached by a rising the commons win over hunger or poverty; a rising won for other reasons makes its leaders chieftains and breaks a lordship.
  - **Influence (✦):** start 20, cap 100, fades above 40. Each season +(mood − 45)/8 (−2..+3), +1 if nobody hungry, −1 if anyone is; promise kept +4, broken −6; petition granted +3, refused −3; brokered rising +5. Spent on law changes, vetoes, calming the commons (15 ✦: unrest −20) and calling a council (50 ✦).
  - UI: Laws tab shows the government, ✦ and actions, and each law's cost or "the council would vote yes"; the People button shows people, ✊ (unrest), mood and ✦ so the top bar stays clear of the status pill.
- **Five more governments [DECIDED, built 2026-12-23]** (nine of twelve, ten with theocracy below; military rule and puppet state wait for war):
  - **Tyrant:** a chieftain, lord, elected lord or oligarchy that crushes a rising (you back the rulers) rules by fear, 50% chance. Law change and veto 40 ✦, proposes laws 80% of springs, influence earned at 0.3×, −4 mood outside the tyrant's family, +5 unrest every season ("tyranny") so it builds until a rising breaks it. Can't be replaced by calling an assembly; a council (50 ✦) or a won rising ends it; if the line dies, back to chieftain.
  - **Guild council:** offered (spring card, 30%) when ≥2 families holding a trade's best worker (skill 75+) have no seat, under a chieftain, council or oligarchy. Seats go to the families of the best masters; the first master's family leads. Laws pass by vote (free if favored, else 15 ✦).
  - **Merchant oligarchy:** offered (30%) under a chieftain, council, guild council or elected lord when the three richest families hold > 60% of the town's silver (and > 120 ◎ in all). Seats go to the richest; Eastmere trades as if its opinion were 25 higher; the seats take 3% of the treasury each season; families off the council −1 mood. Law change 20 ✦, veto 15 ✦.
  - **Town assembly:** called by the player (60 ✦) from anything but a tyrant. Every household votes; laws cost 5 ✦ (free with a majority) but are debated for a season before they pass. +2 mood, influence earned ×1.5.
  - **Elected lord:** a council, guild council or oligarchy that has sat 6+ years may offer to choose a lord for life (25% of springs); also 50% of the time when a hereditary line dies out. The council's most influential family's head rules until death, then the council chooses again. Law change and veto 18 ✦.
  - Any government holds at least 5 years before a change is offered. Refusing a change costs 20 ✦ (or nothing, for the council's lord) and the families pushing for it lose favor.
- **Studio round: saving, UI redesign, housing zones, desire paths [DECIDED, built 2026-12-24]** (Caleb: "saving didn't work… full ui redesign with no slop… housing zones where the characters decide where their houses go and can buy or rent or overtake… walking paths turn into roads"). Built by three parallel teams on a shared contract (types: Zone, HousingView, WearMsg; stubs housing.ts / paths.ts), then merged:
  - **Saving**: every 20 s, after each action, and when the page is hidden (was: once a season only).
  - **UI ("the town's ledger")**: walnut and bone, square and flat; one red-ochre accent that always means "this needs you"; IM Fell English for headings, Alegreya Sans for text (bundled); ~75 hand-drawn line icons, no emoji. Thin top strip; steward checklist top-left (foldable); news line for each chronicle entry; build bar of categories opening trays (locked items say why); one right-hand **Ledger** drawer (People, Families, Work, Laws, Money, Eastmere, Chronicle); compact cards. Status-pill corner kept clear in Home Screen mode. Manual road tool removed; **zone tool** (drag/resize, 15° turns).
  - **Housing zones** (housing.ts): the player marks zones; houses are no longer player-built. Families needing a home (tents, crowded houses, newlyweds, newcomers, the displaced) take an empty house first (buy 45 ◎ or rent 2 ◎/season), else build on a plot in a zone, chosen by trade workplace, kin, well, devotion, road, smoke and land price (8 ◎ at the centre → 0 at 50 m); they pay timber + land and own it, or the town builds for a family in need that can't pay and lets it. **Overtakes**: powerful families buy out struggling ones, the town is offered a price for a let house, a lord or tyrant seizes, landlords evict, creditors foreclose; cards let the player forbid (10 / 25 ✦); the displaced move, lodge with kin, go back to the camp or leave, with grudges and unrest. Stage checks for houses point to the zone tool. Bot: all families housed in year 1; 21–34 people at year 25; ~1–2 overtakes per 25 years.
  - **Desire paths** (paths.ts): every step wears the grass (cell + ¼ to neighbours); wear decays with time constants 450/450/900 s by season, none in winter; path ≥ 20 (off < 11) walks at 2.9, road ≥ 110 (off < 60) at road speed. Building over a path clears it; people route around and a new path forms. Painted as soft trodden ground under the laid roads; saved compactly. Only the old road east is fixed and unbuildable.
- **Fire and the granary [DECIDED, built 2026-12-24]** (Caleb: "do fire and the granary").
  - **Fire** (fire.ts): lived-in houses (×2.5 in winter), bakehouses, smithies, bloomeries, charcoal piles and mills sometimes catch fire; stores, chapels and the like rarely; fields, wells, pits, the green and the camp never. None in a town's first two seasons. A fire grows from nothing to burned down in about 55 s of game time if nobody fights it, and above 35% heat it can leap to any building within 5 m (edge to edge), so packed housing zones burn together.
  - **Fighting it**: everyone within 40 m who is well (and not a trader on the road) drops what they're doing, night or day, and throws buckets from the fire's edge. A well within 30 m gives proper water; without one they fetch it from the stream at 30% of the speed. Tested: no well, a house fire took four houses; a well, seven people saved the house in about a minute; a well and a fire watch, out in 8 s.
  - **Fire watch** (Hamlet, 10 timber, no workers): buckets, hooks, a ladder and a bell. Fires within 55 m are fought 2.5× faster and the bell calls people from 75 m. A design change from 11.11.2 (which had 1–2 workers): the neighbours are the firefighters; the post equips and summons them, so no new job.
  - **Burned down**: the building is gone (a store loses 60% of its share of the goods); the household goes to an empty house, kin, any house with room, or the camp, and seeks a new home as the displaced do; the family's mood drops, the town's a little. Bubbles, chronicle, steward ("Fire at …!", with what would help) and skip-ahead stops.
  - **Granary** (Hamlet, 20 timber, no workers): keeps 150 food; what it keeps spoils at a quarter of the usual rate, bread first, then vegetables, flour and grain. Flour and grain now also spoil a little without one (4% a season; bread 35%, vegetables 25%). The steward suggests one when 20+ food spoiled last season.
  - In 15-year test towns: 3–8 fires, all put out (compact towns with wells). A town that spreads out or skips wells and a fire watch will lose buildings.
- **Building redesign [PROPOSED 2026-12-24]** (Caleb: "get ready to redesign every building to look better"). Workbench built: **gallery.html** (live at …/CityBuilder/gallery.html) shows all 22 buildings in a grid under the game's lighting, with switches for season, time of day, under construction, working, on fire and family roofs.
  - **What the gallery shows today**: every building is a beige box with a four-sided cone roof, so the town reads as one repeated shape; walls have no structure (no frame, footing, windows, eaves); roofs have no thickness or overhang; trades don't read from above (smithy, healer, woodcutter look alike); scale is inconsistent (the shrine and well are tiny next to a 5 m house); colour is flat.
  - **Proposed look: a hand-made model village.** Chunky, slightly exaggerated proportions that read at the play zoom on a phone. Timber frame (dark oak beams) over lime-washed wattle and daub, on a stone footing; steep thatch with real thickness, overhanging eaves and a ridge; small shuttered windows and a proper door; chimneys where there's a hearth. Every building gets a silhouette and props that say what happens there (the mill tower and sails, the bakehouse's clay oven dome, the smithy's open forge and anvil, sacks, logs, barrels, tools). One warm, limited palette shared by all.
  - **How**: a small **building kit** in code (wall panel with frame, footing, thatch roof with eaves and ridge, gable, chimney, door, shutters, fence, props), so every building is assembled from the same parts and stays cohesive; each building merged into a few meshes (by material) to keep draw calls low at 100+ buildings. Houses vary (size, roof pitch, chimney side, windows) from their id, so a street isn't one house repeated. Later eras swap parts (tile roofs, stone walls) instead of new models.
  - **Order**: the kit and the house first (the most common), then food (field, mill, bakehouse, storehouse, granary), then wood and iron, then services and faith; check each in the gallery and in a busy town for frame rate.
  - [DECIDED 2026-12-24] Code-built kit (Caleb: "yeah code kit, start with the house"). `src/render/kit.ts`: one palette (plaster, timber, stone, thatch in three ages, …), parts (footing, framed walls, layered thatch roof, chimney, door, windows with shutters, woodpile, barrel, wattle fence), and per-face shade variation so surfaces aren't flat. Colours are baked into vertices, so a kit building is **two draw calls** (parts that take snow, parts that don't), whatever it's made of. Kit materials let snow lie on steep roofs.
  - **House [DECIDED 2026-12-24, done]** (`src/render/houses.ts`): a timber-framed cottage on a stone footing with layered thatch and a chimney (smoke rises from its top). Varies by id: length, depth, wall height, roof pitch, thatch age, chimney end, door position, windows and open/shut shutters, woodpile / water butt / bench, and a fenced kitchen garden behind. **Family colour moved off the roof**: it shows on the painted door and shutters, a faint tint in the lime-wash, and the ridge binding (which still reads from the play camera). Landlord pennant kept.
  - **All buildings [DECIDED 2026-12-24, done]**, built by three agents in parallel, one file each under `src/render/kit/` (registry.ts says which kinds the kit draws; each group keeps its own parts file):
    - Food & stores (`food.ts`): **tower mill** (lime-washed or tarred tower, reefing stage, thatched cap and tail pole, lattice sails high on the front, cloth spread when working and furled when idle; it replaced a first post-mill version Caleb didn't like), bakehouse with a glowing clay oven and loaves on a let-down counter, storehouse with a hoist and open lean-to, granary on staddle stones under a pyramid thatch.
    - Wood & iron (`industry.ts`): woodcutter's log store and yard, ore diggings with rusty pools, charcoal clamp with a turf hut that smoulders after work, bloomery shaft furnace with pumping bellows and sparks, open-gabled smithy with a glowing hearth and anvil sparks, silver mine adit with a windlass and refining hearth.
    - Services & faith (`services.ts`): windlass well, wayside shrine with a candle, healer's hut with herb beds and drying racks, walled churchyard with a lychgate and a yew (graves vary: stone and wooden crosses, slabs; new graves mounded), stone chapel with buttresses, lancets, rose window and a swinging bell, village green with maypole and trestles, settlers' camp with tents, cart and cooking fire, fire watch with a bell tower and red buckets.
    - Later: promote the shared parts (transform kit, roofs, props) from the three parts files into kit.ts.
- **Portrait check-in [DECIDED 2026-12-24]**: folded (outer screen) or held upright, the phone shows the town at a glance instead of "turn sideways" (the title screen still asks to turn). Top, kept on screen: season and year, people, mood, silver, bread, wood, and pause / play / skip to the next event. Then: the town's aim, the waiting decision (answered there), what needs you (the steward's list without map buttons), the treasury's year ahead, the chronicle since you last turned to the map (older entries dimmed), and up to 8 key people with how they are. No building or map in portrait; the 3D town isn't drawn meanwhile, to save the battery. `src/ui/checkin.ts`. **Part 2 [DECIDED 2026-12-24, built]:** a market line (today, with Eastmere's traders if they came, or the days till the next and what the last took); last season's report, folded; and the families: size, wealth tier and purse (red if they lost silver), ruler or council seat, how they feel about the town's leadership, and what they care for.
- **Meadow grass [DECIDED 2026-12-24, built]:** tufts in clumps over the open meadow (none on paths, roads, the river bank or under buildings), and the same tufts along path edges. Made to look good close up and cost little: 6 bent, tapered blades a tuft (darker root, lighter tip), a cheap material, no shadows, 20 m chunks culled off screen and beyond ~30 m (+½ the camera's height) from where the camera looks, and none at all once the camera is above 55 m. Test: +9–16 draw calls and ~3–5% triangles close in, nothing zoomed out.
- **Zones are a layer [DECIDED 2026-12-24, built]:** housing zone outlines show on the **Zones** layer (first in Layers), while drawing or editing a zone, while placing a house, or with a zone selected; otherwise they're hidden, and tapping the ground doesn't select one.
- **Title screen from in play [DECIDED 2026-12-24, built]:** Ledger → Chronicle has **Title screen** beside Save to file: the town is saved and the title opens (continue, load, or begin a new town; the old town is kept as the backup).
- **Gowns [DECIDED 2026-12-24, built]:** a gown is dyed a lighter shade of the family colour (32% toward undyed linen), so women stand apart from the men of their family but still read as kin.
- **Countryside and the river [DECIDED 2026-12-24]**: the flat town square (to ~84 m) rolls out into hills, hedged fields and wooded ridges to ~820 m, with fog pushed back so they read. A river comes out of the north-west hills, runs along the north of the town (z ≈ -57 to -76, ~7 m wide) and turns south past the east road. Ways across: a ford with stepping stones (-30,-57, walked at 0.6× speed), a timber footbridge (40,-68) and the road bridge east (x ≈ 107). Rules (`src/sim/terrain.ts`): nothing is built on the water, a crossing or within 1.1 m of the bank; people never walk in water; no desire paths on water or crossings. In winter the river freezes from the edges. Trees by kind (pine, spruce, oak, beech, birch) with seasonal colour and bare winter crowns; undergrowth, reeds, and meadow flowers in spring and summer. [OPEN] fire buckets don't yet fetch from the real river; old saves keep any building that now stands in the river.
- **Telling women apart [DECIDED 2026-12-24]** (Caleb: hats clip hair; hard to tell women apart): women's gowns are full and belled to the ground; hair is hidden under close linen coifs and veils (it poked through); a woman in a coif shows her braid down the back. Men keep tunic and hose.
- **Townsfolk figures [DECIDED 2026-12-24]**: kit-style people (`src/render/people.ts`), one instanced mesh each for near (within 32 m, ~1300 triangles) and far (~190) figures, posed in the vertex shader. Clothes in the family colour; skin, hair and headwear vary by person. Men in tunic and hose (hood, cap, straw hat or bare; some beards), women in gowns with veil, coif or plait; children have bigger heads, elders grey hair and a stoop. Dress by trade (straw hats for farmers, aprons for smiths, bakers and builders, the priest's robe, tools in hand when working) and hoods and capes in winter. Walk cycle from real movement, carrying poses, and work motions (chopping, hammering, stooping to reap, digging). [OPEN] not yet measured on the iPhone with big crowds close up.
- **Save backup [DECIDED 2026-12-24]** (`src/ui/saves.ts`): besides the save each season, a backup slot holds the last save of the previous year, and the town you had before beginning a new one (a new town now asks for a second tap). The title offers Save to file (the iPhone share sheet: Save to Files or iCloud), Load from file and Restore backup (the two swap, so it can be undone); the Chronicle page has Save to file too. The game asks the browser for persistent storage.
- **Smarter staffing [DECIDED 2026-12-24]** (`src/sim/staffing.ts`; Caleb: a basic trade could be emptied by the jobs above it): a job marked **Keep 1** on the Work page gets one worker at each of its workplaces before the list is filled (woodcutters and bakers by default; not builders, gravediggers or carters). The wood alarm now looks ahead: the store's trend over the last few days and what the coming winter will burn (with a margin for the ovens). When wood is short, the camps are staffed first and up to every place, past their "Wanted". The steward says how many days the wood will last and offers the fix in one tap: Keep 1, To top (moves the job to the top of the list), or build another camp when the woodcutters are all at work.
- **Woodcutters' stands [DECIDED 2026-12-24]** (Caleb: the woodcutter never visibly fells or replants). Each woodcutter's hut keeps a managed wood of up to 28 trees 5–15 m around it (`src/sim/woodland.ts`, drawn by `src/render/stands.ts` with the countryside's tree shapes and seasons). A woodcutter fells the biggest tree (it topples away from the hut), comes back on the next trips to cut the trunk into lengths beside its stump, then grubs the stump and plants a sapling, which grows to a full tree over about five growing seasons (not in winter). A new hut stands in a young wood. Wood output is unchanged (`CHOP`); trees under anything built later are dropped and replanted elsewhere.
- **Path and road detail [DECIDED 2026-12-24]** (Caleb: paths look basic). `src/render/pathDetail.ts`: a fine tiled earth texture over every path and road (grain at two scales, pebbles on the well-trodden parts, hairline cracks), edges broken up at the small scale with a darker lip where earth meets grass; wheel ruts either side of a lighter crown on worn and laid roads; grass tufts along the edges and verges (they take the meadow's seasonal tint and the snow) and the odd loose stone. One extra texture and two instanced meshes (2 draw calls); tufts are rebuilt when the wear map or roads change, never under buildings.
- **Carters [DECIDED 2026-12-24]** (Caleb: transport between buildings is the big issue). Measured before: millers spent 17 % of their time working and ~75 % walking, bakers 22 %, diggers 17 %; every workshop fetched its own inputs and carried its own goods. Now carters (`src/sim/carting.ts`), an unskilled job in the Work list (after the millers), one place per 3 working workshops, push a handcart that holds 3 loads (30). Each trip goes to the workshop that most needs it (inputs below one batch first, then low inputs, full shelves, nearest), brings its inputs from the store, topped up to 8 batches and shared in the recipe's proportions, and takes its finished goods back on the same trip. Workshops: mill, bakehouse, charcoal pile, bloomery, smithy, silver mine and the diggings (which dig onto a pile for them). Woodcutters and fields still carry their own. With carters about, workshop workers keep up to 3 loads on the shelf instead of carrying each one, and wait for a delivery only when a carter is already on the way (40 s at most), otherwise they fetch it themselves, so a town without carters works as before. Result on the test save over a year: mill 75 % working / 4 % fetching (was 17 / 80), bakehouse 64 / 18; bread made 350 → 570, flour 210 → 290, tools 4 → 7, iron 8 → 12. The cost is their wages and the people they take from other work. The Goods page shows each workshop's working / fetching / waiting (commuting not counted) and warns when a workshop spends half its time fetching or carters can't keep up.
- **Work list shows only what exists [DECIDED 2026-12-24]**: a job appears once the town has its workplace (builders and millers, who can grind by hand, always). Hidden jobs keep their place in the order; moving a job swaps it with the next shown one.
- **Ore veins [DECIDED 2026-12-24]** (Caleb: mining should be over veins). Fixed for the map like the river (`src/sim/geology.ts`). Bog iron lies in the wet ground 1–20 m back from the river (richest ~8 m) and in two marshy hollows (52,42) and (-62,18): about a quarter of the land has some. Silver is in three veins in the rock at the edges: south-west (best), north-east short of the river, and a thin one in the south, about 3–4 % of the land. A mine's richness is the mean over its footprint, set when it's placed: below 10 % it can't be placed at all ("No silver here"); otherwise it works at ×(0.3 + richness) (fair ground, 70 %, is the old pace; rich up to ×1.3, poor down to ×0.4), and a silver vein holds 1200 × (0.4 + 0.86 × richness) ore. Old saves count their mines as fair. Finding them: rust-red seeps and orange stones over bog iron, low grey rock with white quartz over silver; the **Ore** map layer (shown by itself while placing a mine); and a live readout while placing ("Ground: rich (82 %): works at ×1.1, about 1180 ore in the vein").
- **Goods page [DECIDED 2026-12-24]** (Caleb: see production quantities along the line and adjust). Ledger → Goods. At the top, **where the lines are short**: workshops waiting for an input (flour, ore, iron, charcoal), producers nobody works (not counting those resting because the store has enough), and goods running down (more went last season than was made, and less is left than went). Then each line (Food; Fuel and iron; Silver) link by link: held now (stores plus what waits at the workshops), made last season, went last season (eaten, burned, used up, sold or spoiled: start + made − end), and made so far this season; under each good, every building making it with workers / places, ground richness for mines, what it is doing (red when waiting or unworked), and its output last season · this season; tap one to go to it. Kept in the sim by `src/sim/production.ts` (a per-building tally each season, the town's last four seasons).
- **Treasury forecast [DECIDED 2026-12-24]** (Caleb: balancing the treasury "seems finicky"). Cause: the treasury swings with the farming year (spring and summer wages ~380–450 ◎ a season with everyone working, autumn and winter ~130–230 while the harvest sells), so it dipped near zero every autumn and the old "can't cover next season's wages" warning fired in healthy towns. Now:
  - Money page → **The year ahead**: the end-of-season balance for the next four seasons from last year's books for each season (a guess until a year has passed), the lowest point and the year's net.
  - **What the laws would change**: ◎ a year for each wages, prices and hearth-tax option against the one in force, also shown on each law in the Laws page. (Typical town: prices ±300–440, wages ±185–280, hearth tax ±30–100: prices and wages are the big levers.)
  - The steward warns, and skip-ahead stops, only when the forecast goes below zero ("runs out in summer"), or the year's net would empty the treasury within ~2 years.
  - Bot check (12 years): forecast error median ~40 ◎ a season; money warnings in 16 of 49 seasons, mostly during real trouble.
- **Snow readability [DECIDED 2026-12-24]**: snow lies in fields' furrows with the ridges showing; fields have an earth bank round the edge; roads and paths darken to wet mud in snow.
- **Map layers [DECIDED 2026-12-24, built]** (Caleb: "layers showing various things would be useful too, like a water coverage layer or a layer for seeing a production line"). A **Layers** button beside the Ledger opens a row of four layers with a two-line key and counts; one layer at a time; tap Layers again or ✕ to close (the build bar hides while it is open, the ledger closes it). While a layer shows, the town dims a little and the layer draws over it; tapping a building still opens its card. (`src/render/layers.ts` draws, `src/ui/layers.ts` is the control; radii come from the sim files.)
  - **Water**: each well's reach (24 m) as one merged blue area; houses framed and marked green (watered) or red (dry).
  - **Fire watch**: fire watch reach (55 m), dashed rings where a well is close enough for buckets (30 m); every building that can burn framed green (both), amber (one) or red (neither); a burning building pulses.
  - **Care & faith**: healer reach (40 m; dashed when no healer works there) and shrine reach (24 m); a chapel with a priest covers everyone; houses green / amber / red as above.
  - **Production**: the goods chains as moving arrows on the ground, gold for food, ember for wood & iron, with a badge for the good. Every workshop takes its inputs from and carries its output to its **nearest store** (storehouse or camp), as the sim does, so lines run field → store (wheat), store → mill → store (flour), store → bakehouse (flour, wood) → store (bread); woodcutter → store; store → charcoal pile → store; diggings → store (ore); store → bloomery (ore, charcoal) → store (iron); store → smithy (iron, wood) → store (tools); store → silver mine (charcoal; its silver goes straight to the treasury). The granary only keeps food from spoiling, so nothing is carried to it. A red ! marks a workshop waiting for goods; a grey ‖ one with nobody working.
  - **While placing** a well, fire watch, healer or shrine its layer shows with the new building's reach under the cross; placing a workshop shows the production layer.
- **People's lives in the town [DECIDED, built 2026-12-24]** (Caleb: "start on showing people's lives in the town"). The town itself should say what's happening, not only the panels:
  - **Bubbles** over a person (or their house, if they're indoors) for about 6 s when something happens: married, a baby, moving in, starting a house, apprentice, master craftsman, back from Eastmere, newcomers arriving, a family leaving, a home lost to an overtake, a strike, a festival, a death (left where they died). Bone-coloured for happy news, dark for the rest; at most 6 at once; tap one to open the person. Not shown while skipping ahead.
  - **Marks over heads**: hungry (bread), sick, cold (winter without firewood); tap to open; hidden when zoomed far out.
  - **Hearths**: every house has a chimney; a lived-in house smokes all winter and at mealtimes otherwise, and goes cold when firewood runs out.
  - **Landlord pennant**: a let house flies a small flag in the owning family's colour by the door (roofs already show who lives there).
  - **Traders** pull a handcart on the road to and from Eastmere.
  - **What people carry** is drawn by shape: sacks on the shoulder (grain, flour, charcoal), logs over the shoulder, a basket held in front (bread, vegetables), a lump of ore hugged to the chest, iron bars, a bundle of tools.
  - **Children** (under 8) are drawn about 60% size, **youths** (8–13) 80%.
  - **Festival gathering**: when a festival is held the whole town (but a trader on the road) leaves work and gathers on the green for a day and a half (two for a grand one), going home at night.
  - Paths retuned after playtest: path at 15 m walked (off 8), road at 80 (off 42), regrowth 900/900/1800 s; short shuffles about one spot wear a fifth as much as trips, so gathering places don't go bare.
- **A cart start, progression, tearing down, joined roads, 15° rotation [DECIDED, built 2026-12-24]** (first playtest: "I dislike starting with a premade city… too much unlocked… no way to delete… roads layer weird… full rotation"; Caleb chose 15° steps):
  - **Arrive with a cart.** A new game is an empty valley with only the old road east. Five families (the same people: Bren and the rest) arrive with a cart: 110 wheat, 25 flour, 105 bread, 50 veg, 120 timber, 6 tools. The player **chooses where to settle** (place the camp; not on a road). The **camp** (cart, three tents, a fire) is the store and everyone's home; Alda grinds by hand there. Each finished house takes the largest family still in tents. Wintering in tents: 25% fall sick, and it's flagged. The first bakehouse becomes *Ashford bakehouse* (Bren works there first).
  - **Stages** (progress.ts): **Camp** (house, field, woodcutter, bakehouse, well; laws: wages, relief) → **Hamlet** when every family is housed, a woodcutter and bakehouse stand and a harvest is in (mill, storehouse, cemetery, healer, shrine; taxes, marriage, inheritance) → **Village** at 20 people with a mill, storehouse and cemetery (festival green, chapel, market, the iron chain; prices and market toll laws; **politics**: changes of government, councils and assemblies) → **Town** at 35 people, 100 ◎ of outside silver, a smithy, a market day held and a festival kept (silver mine; tithe on wealth). Each step is a card listing what's new. Locked buildings show greyed with 🔒 and the stage; locked laws show when they open. The stage checklist is the steward's aim (tap a missing item to build it); after Town, open aims (chapel and priest, 50 people, a silver mine, 75 people). Old saves start at Town (nothing taken away). Bot (never manages, follows the checklist): hamlet in years 1–2, village 3–15, town ~25; all towns alive at year 25 (20–34 people).
  - **Tear down** from a building's card (tap twice): half the timber back (all if unfinished), goods inside go to the store, workers re-plan. A family's house only if an empty house can take them; not the last store; not a cemetery with graves. **Erase** in road mode removes a road (not the road east).
  - **Roads** are painted into one ground texture (round joins, worn edges, a trodden middle): crossings merge instead of stacking. Road ends **snap** to an existing road's end or bend (3 m), else the nearest point along a road, else a building's door. Buildings can't be placed on roads.
  - **Rotation in 15° steps** (↺ / ↻ while placing, angle shown). rot stays in quarter turns (fractional sixths); quarter turns behave exactly as before; angled footprints are rasterised onto the walk grid and overlap uses a separating-axis test (half a metre clear around angled buildings).
- **The steward: what's happening and what to do [DECIDED, built 2026-12-24]** (first playtest, Caleb: "not knowing what's happening or what to do"). A panel at the top of the right column:
  - **Current aim**, one at a time with a progress bar (9 in order: see the first winter through, build a mill, 25 people, a season of food into winter, make your own tools, bring in 100 ◎ of new silver, hold a festival, chapel and priest, 50 people). Reaching one logs it in the chronicle; tapping it explains why and offers a button (build it, open trade…).
  - **Up to 5 problems**, worst first (red: hunger, food short, wages unpaid, treasury can't pay, cold; amber: firewood before winter, treasury running dry in N seasons, the commons, promises due, empty key jobs, sickness, the unburied; open circle: houses without water, idle workplaces, idle people, crowding, surplus to sell, influence going to waste). One is open at a time with a plain-words reason and **one button to the fix**: place the building, open the Work list / Laws / Money tab, open Eastmere's trade, or fly the camera to the building.
  - **Fewer interruptions:** routine season summaries no longer stop the game; "Last season's report" under the steward shows the last one. Summaries with bad news (hunger, cold, unpaid wages…) still stop it.
  - **Eastmere** folds to one line (opinion, orders) until tapped, unless a promise is pending. The year-5 prototype end card is gone.
- **The economy as a game [DECIDED, built 2026-12-23]** (Caleb: "it should need input to balance best… it needs to be a game"). Before: silver went round in a closed loop (wages out, food sales back), with autopilots (pay rise, market day) and one dominant law (low wages: 37–40 people at year 30 vs 27–36 fair). Now:
  - **Wages matter both ways.** Paid workers work at ×0.85 (low) / ×1 (fair) / ×1.1 (generous). Under low wages, each autumn a skilled worker (best trade 50+, age 18–50) may leave for Eastmere with spouse and young children (15% × candidates, at most 1 a year; never the ruling family's, Bren's story people or anyone in a card). Newcomer families come at 15% / 40% / 70% a year by wage law.
  - **No automatic pay rise.** New grievance: *a fat treasury and thin wages* (+6 unrest when the treasury holds over 4 seasons of wages and wages aren't generous).
  - **Prices law** (new): cheap ×0.75 / fair ×1 / dear ×1.35 on what the town store charges families for food, firewood and tools. Poor and comfortable families favor cheap and resent dear; dear adds the *dear bread* grievance (+6).
  - **Tithe on wealth** (new tax option): once a year each family pays 10% of its silver above 20 ◎ a head. The rich resent it, the poor favor it; rulers (usually rich) will propose to drop it.
  - **Silver leaks out:** half of what families spend on comforts at market day buys goods from away and leaves town. Families who leave take their silver.
  - **Silver comes in from outside only:** Eastmere has its **own prices** (base × a factor per good drifting 0.6–1.6 each season; "short there" / "a glut there" tags on the trade panel), so a surplus sells for what Eastmere pays, not the town's glut price. The **silver mine** now yields 6 ◎ per refining (6 ore + 2 charcoal) from a 1,200-ore vein (~1,200 ◎ over its life), if staffed and fed charcoal.
  - **Money tab (◎)** in the People panel: treasury and its change last season, "lasts about N seasons at this rate", last season's books line by line with the law each line answers to, where the town's silver is (treasury / rich / comfortable / poor, with a bar), and silver spent on goods from away.
  - Bot results, 30 years (3 runs each, laws fixed, bot never adjusts): low wages 2–6 people; fair 7–21; generous 11–23; fair + selling surplus 15–29; fair + tithe on wealth + trade 24–38; generous + dear prices + trade 18–54. Default towns hold steady for ~10 years, then decline slowly if nobody acts.
- **Faith and festivals [DECIDED, built 2026-12-23]** (src/sim/faith.ts; Services build group):
  - **Shrine** (2×2, 5 wood, no worker): houses within 24 m have somewhere to pray, +2 mood (+4 for the Devout).
  - **Chapel** (6×8, 40 wood, 1 priest; Priest is a new job, top of the Work list by default): while a priest serves, everyone +3 mood (+6 Devout), and +1 ✦ a season (pride). The Devout with neither chapel nor shrine: −4. The priest holds services, visits houses and tends the chapel garden (vegetables). The priest is chosen from people the crafts can spare (low craft skill; the Devout preferred), and lives on **offerings**: each season every other family gives 0.3 ◎ an adult (0.6 for the Devout) to the priest's family, so a priest never drains the treasury. Devout families may ask for a chapel.
  - **Festival green** (8×8, 8 wood): each year when the harvest is in (end of autumn), a card: **grand** (1 wheat a head + 10 ◎) or **modest** (½ wheat a head, no silver), or skip. Effects: festival mood +8 / +4 fading over about four seasons, unrest −15 / −8, influence +4 / +2. **The fair:** visitors spend 1 / 0.5 ◎ per townsperson; 30% goes to the treasury as stall fees, the rest to the families. **Tradition:** each year in a row adds 10% to every effect (up to ×2); a priest's blessing ×1.25; a theocracy ×1.25. Skipping after 3+ years breaks the tradition: everyone −6 mood, unrest +8, −4 ✦. A festival is never allowed to eat into the year's wheat (4 a head stays); if the town can't afford it, the tradition waits without breaking.
  - **Theocracy** (10th government): offered in spring (30%) when a priest serves, the town is troubled (unrest ≥ 40, anyone hungry, or a 5-year festival tradition), and the priest is devout or a fifth of adults are; from chieftain, council, elected lord, guild council or oligarchy. The priest's family rules while a priest of theirs serves (when the priest changes, the new priest's family leads; with no priest, a council of elders). The Devout +3 mood; families with no devout adult −3. Law change 30 ✦, veto 20 ✦, proposes laws 60% of springs, influence earned ×0.8.
  - Balance: a 30-year bot test with all three buildings ended at 19–45 people (median ~29) against 18–34 without a festival. Without the fair's outside silver, festivals sank the town (median ~13): families on the edge turn any silver drain into poor relief.
- ~~**Pay rise**~~ [REPLACED 2026-12-23 by the economy as a game, below]: the treasury used to raise wages automatically when it held more than 3 seasons of wages. Removed: wages are the player's call, and a full treasury with thin wages is now a grievance instead.

### 11.11 Service buildings [DECIDED]

Buildings that don't produce goods. They **cover an area** (walking distance, so placement matters like everything else), may need **workers**, and either meet a need directly or provide something raw to the houses nearby. Houses outside coverage have that need unmet.

#### 11.11.1 Water & sanitation
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Well | 1 | None | Water to nearby houses | Water is coverage, not a hauled good. Brewery, tannery, dye works and bakehouse need a well or river nearby. Firefighting draws from it. |
| Cistern | 2 | None | Water storage | Keeps wells working through drought and siege |
| Aqueduct & fountain | 3 | 1 keeper | Water to a whole quarter | Needs **mortar knowledge**; a big pride building |
| Latrines / cesspit | 2 | 1 (gong farmer) | Sanitation | Reduces disease; without them plague spreads faster (era 5). Smelly. |
| Bathhouse | 3 | 1–2 | Health, leisure | Uses firewood and water |

#### 11.11.2 Safety
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Fire watch / bucket post | 1 | 1–2 | Fire response nearby | Needs a well in range. Fire spreads between wooden and thatch buildings; tiles and stone slow it. |
| Watchtower | 1 | 1 | Early warning of raids, sees fires | Extends what the player can see on the map |
| Palisade / stone walls & gate | 1 / 3 | Guards at gates | Defense | Stone walls need cut stone and mortar. Terrain in battles (12.6). |
| Barracks | 2 | Soldiers | Trains and houses soldiers | Soldiers are villagers taken from other work |
| Jail | 2 | 1 jailer | Holds criminals, captives, rebels | How captives are treated here affects their future loyalty (12.8) |

#### 11.11.3 Life & death
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Cemetery | 1 | 1 gravedigger | Burial | Without one: unhappiness and disease. **Grows visibly with every death**; family plots and notable graves are tappable (10, "the map remembers"). When full, a new one is needed. |
| Healer's hut → Hospital | 1 / 3 | 1–3 | Care for the sick and injured | Uses medicine; hospital often run by the church |
| Midwife | 1 | 1 | Safer births | Fewer mothers and infants lost; more children grow up |
| Apprentice hall / school | 3 | 1 teacher | Faster skill growth for children | Teaching beyond family lines; books make it better |

#### 11.11.3a Built: well, cemetery, healer [2026-12-22]
- **Well:** waters houses within 24 m. A house without water: −8 mood and a small chance of sickness. The town starts with a well in the middle; the outlying Thorne house is just out of reach.
- **Cemetery:** the town starts with the **Old churchyard** (28 graves) holding four founders, "died before the town's chronicle". When someone dies, a gravedigger (only staffed while burials wait, plus a little yearly tending) carries them to a grave; gravestones appear as graves are added, with crosses and taller stones for notable people, and the cemetery card lists them with a note ("Master miller", "Head of the Cobbs", "Son of…"). Unburied dead: −6 mood for their family and sickness risk in their house; after two seasons they're buried in a field with no grave. No cemetery at all: −4 mood for the bereaved. A full cemetery asks for another.
- **Healer's hut:** one healer treats the sick within 40 m (indoors) or gathers herbs. Sickness and infant deaths fall with the healer's skill (×(1 − skill/160), at best ×0.35), and the sick recover sooner. Edda Ashford starts with healing 45.

#### 11.11.4 Faith
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Shrine | 1 | None | Basic faith | Early, small radius |
| Chapel → Church → Cathedral | 2 / 3 / 4 | 1 / 2 / 4+ priests | Faith, festivals, pride | Uses candles, relics, wine. Cathedral is a multi-generation project. |
| Monastery | 2 | Monks | Faith, scriptorium, hospital | Where knowledge is written down; a huge loss if it burns |

#### 11.11.5 Commerce & storage
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Stockpile → Storehouse | 1 / 1 | Haulers | Storage | Shortens hauling trips |
| Granary / root cellar | 1 | None | Food storage | Slows spoilage; better with pottery |
| Market | 2 | Traders (families' stalls) | Where families buy and sell | Center of the money economy (11.10); a magnet for merchant families |
| Trading post | 2 | 1–2 | Trade with neighbors | Wine, spices and envoys pass through here |
| Inn | 2 | 1–2 | Lodging for travelers and envoys | Foreign envoys stay here; better inn = better first impression |

#### 11.11.6 Leisure & community
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Tavern | 2 | 1–2 | Leisure | Serves ale; where grumbling and plots start (9.2) |
| Festival green | 1 | None | Festivals, traditions | Traditions grow stronger the longer they run (11A.3) |

**Built: ale and the tavern [DECIDED 2026-12-24]** (src/sim/tavern.ts; both unlock at **Village**)
- **Brewhouse** (5×4, 15 wood, 2 brewers, Food & stores): 4 wheat → 6 ale; the casks go straight to the store. Bread comes first: the brewer leaves 4 wheat a head in store, and stops at 40 ale. Carters bring the wheat when there are carters. Families with a **brewing shed** yard brew a little at home (1 wheat → 1.5 ale per chore, same wheat rule).
- **Tavern** (6×5, 25 wood, 1 taverner, Services): a jettied timber alehouse with an ale-stake, a sign and benches out front; its windows glow while it's open. The taverner keeps it in the day and **through the evening**. At dusk each adult has a 45% chance to drop in on the way home for a cup: one ale, 0.4 ◎ by the Prices law, paid by their family (the Money tab's "The tavern" line).
- **Effects:** while a tavern is open, mood +2 for everyone, +5 for regulars (2+ cups a season). Unrest: in a calm town (below 25) it lets off steam (−3 a season); once the commons grumble, **tavern talk** spreads it (+3, more the busier it is). The panel shows what the town is talking about: their grievances, or idle talk of the harvest and the richest family's silver.
- Work list: Taverner after the healer, Brewers after the millers (old saves get them in the same places).

#### 11.11.7 Government & law
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Seat of power | 1 | Ruler, officials | Government | **Changes with government type**: longhouse (chieftain), manor hall (lord), temple (theocracy), guildhall (guild council), town hall (assembly), fort (military rule). A coup can mean a new seat and an old one left empty. |
| Courthouse | 3 | 1 judge | Rules on land disputes | Cheaper influence cost for land rulings nearby |
| Notice post / town crier | 1 | 1 crier | Faster news | Laws and announcements reach families faster |

#### 11.11.8 Infrastructure
| Building | Era | Workers | Provides | Notes |
|---|---|---|---|---|
| Roads (dirt → paved) | 1 / 3 | None | Faster walking | Paved roads need cut stone |
| Bridge | 1 | None | River crossings | Wooden early, stone later; key ground in battles |
| Ferry | 1 | 1 | River crossing before a bridge | |

## 11A. Influence

### 11A.1 Core [DECIDED]
- **One town-wide pool.** Influence is essentially a currency: the player's main resource as "the town."

### 11A.2 What it represents [PROPOSED]
- The town's collective voice: how strongly the people back the player against leaders and families. Happy, proud, prosperous town = loud voice.

### 11A.3 Earning [PROPOSED]
- **Prosperity:** needs met, food stored, people content.
- **Pride:** monuments, churches, festivals, great buildings, masterwork goods.
- **Keeping promises:** families make requests ("we need a well in our quarter"); delivering earns influence, ignoring drains it.
- **Getting through crises:** surviving famine, brokering peaceful handovers.
- **Traditions:** yearly festivals and customs that grow stronger the longer they run.

### 11A.4 Spending [PROPOSED]
- Veto or delay a leader's action.
- Push a policy or law through.
- Rule on land disputes; protect weaker families.
- Back a side in a coup or election.
- Arrange key marriages, including diplomatic ones.
- Sway where families settle.

### 11A.5 Government sets the price [PROPOSED]
- **Tyrant / lord:** slow to earn, expensive to spend.
- **Council:** moderate; can sway votes.
- **Assembly / commune:** cheap and plentiful, but everything needs a vote, so you need a lot.

### 11A.6 Guardrails [PROPOSED]
- **Decay** when hoarded, so it gets used.
- **Spends have side effects**: e.g. blocking a family's land grab costs influence *and* earns that family's resentment. Family opinions/grudges exist as character and story state, **not** as a second currency.

## 12. Diplomacy & war

- [DECIDED] Diplomacy with other civilizations is a must; war is allowed.

### 12.1 Neighbors are real towns [PROPOSED]
- Neighbors run on the **same systems** as the player's town: families, government, leader, era, coups, famines, bad heirs.
- Behavior comes from their **leader's traits and government** (merchant oligarchy wants trade; theocracy cares about faith; military ruler looks for weakness).
- A neighbor's coup can flip its attitude overnight.
- **3–6 neighbors** on a small regional map (phone-readable).

- **Built: the region [DECIDED 2026-12-24, built]** (`src/sim/region.ts`, `src/ui/regionUi.ts`). Four neighbours, each a lighter model of a town:
  - **Eastmere** (east, 1 day; a council under a headman; a market town that trades and doesn't raid), **Wulfstead** (north, 2 days; a hereditary lord, warlike and proud, with an heir), **Brackwater** (south, 2 days; an abbey town under a pious, generous abbess), **Coldridge** (west, 3 days; a greedy chief on poor land).
  - Each has people, food (a harvest each autumn; settles near a normal level, so famine takes bad years in a row; Coldridge's land is poorer), wealth, unrest, families, a **ruler with two traits** (Warlike, Greedy, Pious, Fair, Cunning, Timid, Proud, Generous; no contradictory pairs) who ages and dies (a lord's heir succeeds; others choose anew), and **coups** when unrest boils over (the government can change). Soldiers ≈ 18% of people (30% warlike, 12% timid, +4% under a lord or tyrant). Our **levy** for comparison: men 16–50, well.
  - **Opinion** drifts each season (12%; Eastmere 6%) toward a target: 35 + the ruler's traits (Pious: +12 with a priest, +4 with a chapel or shrine, −3 without) + pacts (trade +10, marriage +15, defence +10) − tribute taken (15) − grudge. Eastmere's opinion is still `s.east.opinion` (trade, requests and market day use it).
  - **Envoys are villagers** (Ledger → Region): pick from the 3 best (Charming, Shrewd, Clever help; Gruff, Stubborn hurt; a Devout envoy pleases a pious ruler) and an aim: **gift** (25 ◎; once per two seasons per town), **trade pact** (35+ opinion; 3 years; 3 ◎ a season from outside, or one more Eastmere trader at market), **marriage alliance** (50+; a spouse from there marries one of our unmarried 18–32s and comes to town; they won't make war while it holds), **defence pact** (60+; 4 years; it matters in war), **demand tribute** (our levy ≥ 1.3× their soldiers; 2 years). Odds shown as good / fair / poor / little chance. The envoy walks the road east and is away for about 0.6 day per day of travel; the answer comes home with them. A hostile town (opinion < 12) may **seize the envoy** (25%, 40% if warlike or proud): ransom or wait (15% a season they're let go; a warlike ruler may have them killed).
  - **What neighbours do** (cards, announced ahead): a friend's **gift** (wheat, vegetables, fine tools or silver); **a match offered**; **famine pleas** (send 30 wheat or 20 bread) and **refugee families**; **tribute demands** from a greedy, stronger neighbour; **threats of war** from a hostile (opinion < 15) warlike, greedy or hungry ruler with enough men (15% a season; a calm spell of 1–1½ years after a threat, raid or payment). A threat gives about two seasons' warning; if they don't think better of it (opinion back to 25, or a marriage), **riders** come and demand silver (about 0.6 ◎ a head of theirs); refuse and they **raid** (a quarter of the wheat, vegetables, flour and crude bread, and a field or house on the outskirts set alight). Until the war layer is built, riders are the war.
  - Shown: the **Region** page (a map coloured by attitude, ! for a war threat, a dot for an envoy on the road; the town's ruler, heir, government, families, people, soldiers vs our levy, food, mood, pacts, news, envoy controls; Eastmere's page keeps trade and requests); steward warnings for war threats and seized envoys; a Neighbours section in the portrait check-in; big news in the chronicle.

### 12.2 Envoys are villagers [PROPOSED]
- Diplomacy is carried out by villagers; charming/clever villagers make good envoys; diplomat lineages are valuable.
- Envoys can be insulted, imprisoned or killed (chronicle events).

### 12.3 What can be exchanged [PROPOSED]
- **Goods** (quality matters).
- **People:** marriages, craftsmen, scholars. Sending a master teaches the neighbor; taking in theirs brings knowledge.
- **Knowledge:** shared, or stolen via spies or luring craftsmen.
- **Influence:** spent to push treaties past a reluctant leader or council.

### 12.4 Relations & treaties [PROPOSED]
- Each neighbor has an **opinion** of the town (trade, marriages, insults, faith, old grudges).
- Treaties: trade pact, marriage alliance, defensive pact, tribute, vassalage (puppet state).
- Grudges persist across generations.

### 12.5 Political meddling [PROPOSED]
- Neighbors can fund a rival family, spread unrest, or back a coup to install a friendly leader. The player can do the same to them.

### 12.6 Combat [DECIDED]

Soldiers are villagers; battle deaths take skills and family futures with them, so **war always costs knowledge**. Combat has three layers: **campaign** (the regional map), **battle** (a 2–3 minute tactical fight) and **aftermath** (the chronicle and the map remember).

#### 12.6.1 Flow of a war
1. **Telegraphed:** a leader "considering war" (8.3), a neighbor massing troops, or the player's own declaration. Envoys can still talk it down.
2. **Muster** (takes about a season): call up levies, pay warriors, hire mercenaries, gather preserved food.
3. **Campaign:** armies march on the regional map and choose to **raid**, **besiege** or **meet in the field**.
4. **Battle:** fought on the tactical layer, or auto-resolved.
5. **Aftermath:** casualties, captives, loot, terms (12.7), chronicle entries.

#### 12.6.2 The army
- **Units are groups of 10–30 villagers**, each led by a **captain** (a key villager, 6.1). **At most 5 units per side**, plus siege equipment, so the field stays readable on a phone.
- Each unit shows three things: **Strength** (how many are standing), **Quality** (equipment quality + veterans, shown as 1–3 marks) and **Morale**.

| Unit | Era | Who | Equipment | Strong against | Weak against |
|---|---|---|---|---|---|
| **Levy** | 1 | Any adult called up by policy | Spears, basic tools | Cavalry (when holding) | Warriors |
| **Archers** | 1 | Hunters make the best archers (skill carries over) | Bows | Anything slow, at range | Cavalry, melee |
| **Warriors** | 2 | Full-time soldiers from the barracks, paid from the treasury | Weapons, armor | Levy, archers in melee | Archers at range, getting flanked |
| **Cavalry** | 3 | Riders from rich or military families | Horses, weapons, armor | Archers, flanking, chasing routed units | Levy holding with spears; forest |
| **Mercenaries** | 4 | Hired with coin; not your villagers | Varies | Same as their type | Loyalty (see 12.6.7) |

- **Siege equipment** is built, not crewed by a unit type: ladders (1), ram (2), siege towers and trebuchets (4, need planks, iron and engineering knowledge).

#### 12.6.3 The battlefield (lanes)
- The field is **three lanes (top, middle, bottom)** in **landscape view**: your army on the left, the enemy on the right, advancing across the screen. Each lane has a few columns of depth, plus a **reserve slot** behind your line.
- Each lane has one terrain type, set by where the battle happens:

| Terrain | Effect |
|---|---|
| Open | No modifier; cavalry's best ground |
| Hill | Defense and morale bonus for whoever holds it; archers shoot farther |
| Forest | Cover from arrows; cavalry can't charge; ambushes possible |
| River crossing / ford | Attackers slowed and exposed while crossing; bridges are choke points |
| Walls & gate | Only in sieges (12.6.5) |

- **Flanking is lane-based:** a unit that breaks the enemy in its own lane can **turn into a neighboring lane** and hit that fight from the side (big morale damage). Winning one lane well can win the battle.

#### 12.6.4 Orders & controls
- **Four orders:** **Advance**, **Hold**, **Flank** (turn into a neighboring lane, only once its own lane is clear) and **Retreat**.
- Archers shoot automatically at whatever is in range.
- **Tap a unit, tap an order.** Drag a unit from reserve into a lane to commit it.
- **Pause any time**, and the game auto-pauses when a captain falls or a unit is about to break.
- **Each captain has one trait ability per battle**, based on their traits: Rally (brave), Ambush (cunning, forest only), Charge (reckless), Shield wall (stubborn).
- A battle lasts **one in-game "day" ≈ 2–3 minutes**. The attacker must break the defender by sunset; otherwise the attacker withdraws and the defender holds the field.

#### 12.6.5 Morale decides battles, not killing everyone
- Units **break and flee long before they're wiped out**. Morale falls with casualties, being flanked, losing the captain, or seeing neighboring units flee. It rises with high ground, veterans, brave captains, **defending home** and shared faith (stronger under a theocracy).
- **Casualty outcome for each soldier:** killed, wounded (recovers; may gain a lasting injury trait) or **captured** (mostly from fleeing units chased down by cavalry).
- **Target numbers to tune:** the loser loses about 20–40% of its soldiers (killed or captured), the winner about 5–15%. A town of 50 adults that sends 20 to battle might lose 3–6 people. That's painful but survivable.

#### 12.6.6 Campaigns, raids & sieges
- **Armies are tokens on the regional map**, marching along routes. Scouts and watchtowers reveal enemy armies sooner.
- **Seasons matter:** levies away in **harvest** season cost food; **winter** campaigns burn preserved food and bring sickness. Running out of supplies brings morale loss and desertion.
- **Raid:** fast and small. Burn fields, steal goods, take captives, leave before the defenders gather. No siege needed. The watchtower and walls are the counter.
- **Siege:** surround a walled town. The attacker either **starves it out** (takes seasons; the defender's granary, cistern and wells decide how long it lasts) or **assaults** it. An assault is a battle where the lanes are **gate, left wall, right wall**: the ram goes to the gate, ladders or siege towers to the walls, and archers on the walls get big bonuses. Defenders can **sally out** to burn siege equipment.
- **Field battle:** armies meet. The side that arrived first and scouted better **picks the battlefield** (and so the terrain).

#### 12.6.7 Before the battle
- **Battle preview:** your units against what scouts can see of the enemy, terrain per lane, and a predicted outcome.
- **"Who's at risk" warning:** lists key or irreplaceable villagers in your units ("Bren's apprentice — the only one who knows ironwork — is in the levy"). You can **exempt** them at a cost: a weaker unit, or resentment from families who still had to send their sons.
- **Last-chance options:** negotiate (needs an envoy), pay them off (coin or goods), or withdraw.
- **Auto-resolve** is always available. It uses the same numbers, plus captain skill in place of your orders. Good for lopsided fights; close fights are better played by hand.

#### 12.6.8 Mercenaries (era 4+)
- **Hired with coin from the treasury**, so they spare your villagers and the knowledge they carry.
- **Loyalty follows pay:** late wages lead to desertion, looting your own town, or **switching sides**. An unpaid mercenary captain can become a **coup claimant** (9.2). Military rule is often founded this way.

#### 12.6.9 Veterans & memory
- Surviving soldiers gain **experience**; veterans raise unit quality, and fighting skill can be taught to apprentices like any trade. **Military lineages** form, and feed military rule (8.2).
- Heroes and cowards from battles become notables (6.1).
- **The chronicle and both maps remember:** named battles ("The Battle of the Ford, 1247"), battlefield markers on the regional map, memorials, war graves in the cemetery, the Burned Quarter after a raid (10).

#### 12.6.10 Combat by era
| Era | What's new |
|---|---|
| 1. Dark Ages | Levy and hunter-archers; palisades; raids are the main kind of war |
| 2. Late Dark Ages | Warriors and barracks; leather armor; the ram; first real sieges |
| 3. Early medieval | Cavalry; stone walls; armor from the armorer |
| 4. High medieval | Steel weapons and armor; siege towers and trebuchets; mercenaries |
| 5. Late medieval | Big wars and crises; mercenary companies; sieges of whole towns that can last years |

#### 12.6.11 Still open
- Exact numbers (unit sizes, morale values, casualty rates): tune in playtesting.
- Whether there's naval or river combat (current answer: no, rivers are terrain only).

### 12.7 War outcomes [DECIDED]
- Towns **can be destroyed** and **people taken** during war.
- **Captured people** brought into your town may later **coup your town and restore their old realm**, or may not (depends on how they're treated and integrated over generations).
- A neighbor that is **mostly destroyed becomes a puppet state** and can fight its way back.
- A neighbor **completely destroyed with no people taken is wiped out** permanently.
- **If the player's town is completely destroyed, it becomes a puppet state**, not game over. The player fights their way back.

- **Built: the first war layer [DECIDED 2026-12-24, built]** (`src/sim/war.ts`, `src/ui/battle.ts`). One war at a time; town time stands still from the moment an army is at the gate until the result is closed.
  - **How a war starts:** a neighbour's war threat comes due (an army marches if they have 6+ soldiers; a smaller town still sends riders with a demand), or we **march on** a town from its Region page (not one bound by marriage; needs 4+ men; trade and defence pacts with them end; other towns think 6 worse of an attacker unless the victim was already hostile).
  - **The preview:** both armies (unit, size, quality ●○○, lane, captain and ability), the ground of each lane, **who's at risk** (key people and best craftsmen in the levy; tap to keep them home, and those who march resent it), a forecast from five quiet runs of the same battle (from "we should carry the day" to "they are much stronger"), and the way out: **pay them off** (about 0.7 ◎ a head of theirs), **let them raid**, or (attacking) **turn back**.
  - **Our army:** the levy (men 16–50, well, not away), split into two units above 12 men; up to a third who work outdoors (woodcutters, burners, carters, diggers) become archers if there are 3+. Quality rises with veterans (half or more) and enough fine tools for everyone. The captain is the unit's head of family or veteran, eldest first; his traits give one ability: **Charge** (Strong; hits much harder for 6 s), **Shield wall** (Stubborn; half losses while holding), **Rally** (Cheerful, Charming, Kind; +30 morale, can turn a rout), **Feint** (Shrewd, Clever; shakes the enemy in the lane). Defence-pact allies arrive in reserve (30% of their soldiers).
  - **Their army:** 85% of their soldiers: levy, bowmen, and under a lord or tyrant the ruler's own warriors; quality from a warlike ruler.
  - **The battle:** three lanes, left to right, at real time with a pause. Orders: **advance, hold, flank** (once its own lane is clear, turn into a neighbouring lane's fight from the side: hits harder and shakes them), **retreat**. Archers shoot what's in range (less in forest, further from a hill). Morale falls with losses, flanking and a fallen captain; a unit below 25 breaks and runs, shaking the rest; broken men are cut down or caught. Each unit has a fortune on the day. **Terrain:** hill (defenders holding it hit harder, and keep it), forest, ford (attackers wade slowly). Defenders start steadier and rally a little. **The attacker must break the defender by sunset** (2½ minutes), or withdraw. It pauses itself when our captain falls or a unit wavers. **Auto-resolve** fights it out at once.
  - **Aftermath:** each unit's losses fall on its own members, a fallen captain first. About half of those cut down die (named in the chronicle), the rest are wounded (sick; 30% come home **Scarred**, a little slower); men caught in a rout are **taken**. Everyone who comes home is a **Veteran**. Earned traits are never inherited. The battle is named ("the Battle of Crow Hill"). Cards follow: **ransom** our taken (12 ◎ each, or they stay there), their **captives** (ransom 8 ◎ each, keep them as a settling family, or let them go home for goodwill), and when we beat a town we attacked, **terms** (silver now, tribute for three years, or a fair peace). Beating off an attack: they stay calm for two years. Losing at home: a harsh raid (40% of stores, two buildings fired).

- **Built: armies on the road, sellswords, the training ground [DECIDED 2026-12-25, built]**
  - **An army marches:** when a neighbour comes to fight, its army takes half a day per day of road (at least a day's warning). The town keeps living meanwhile; the steward warns ("Wulfstead's army is on the road: about 14 men, here in 1 day"), and the Region map shows a red ⚔ moving along the road. On arrival the war preview opens and town time stops.
  - **Sellswords:** most wars, a band of 4–9 can be hired from the preview for 6 ◎ a man: seasoned (●●○), they fight in the line with a Charge, and their dead are not the town's.
  - **Training ground** (village stage; 10 ◎; no workers): on the 2nd and 4th day of each season, men 16–50 leave work late in the afternoon (or come after, if busy) to drill there: archery at the butts, pells, spear drill. Each session +10 drill (0–100); −3 each season. A unit's quality comes from its men's average drill (veterans count as 60): 40+ seasoned (●●○), 80+ hardened (●●●); enough fine tools for every man adds one more. With a training ground, men with drill 40+ can be archers (as well as the outdoor workers). Its card shows the men's drill, how many could be archers, and when the next drill is. It costs a little work time on drill days.

- **Built: the palisade, sieges, the watchtower [DECIDED 2026-12-25, built]** (`src/sim/walls.ts`, `src/render/kit/defence.ts`)
  - **The palisade is planned by the town, not drawn:** "Raise a palisade" (Services menu, the Region page, or its own card; village stage) rings the houses and the workshops within 28 m of one (fields and far-off mines stay outside) with sharpened stakes, 3.5 m out. **Gates** open wherever a path or the road crosses, and gaps are left at the river and wherever a building stands on the line; gates follow the paths each day, so nobody walks through stakes. It blocks no one. Cost: ½ wood a metre. Up to 3 builders raise it a stretch at a time, all round (about 4 days for a 300 m ring in a small town). Trees on the line are cleared. As the town grows past it, **Extend** re-rings it (paying for the new length).
  - **Walled** = finished, with 3 houses in 4 inside. Then an attacker who has 2.2× our levy **storms the palisade** at once; otherwise they **lay siege**: they camp outside for 2–4 days of supplies, burning something outside the walls most days. Meanwhile the town lives on; the Region page and the steward offer **Sally out** (a field battle) or **Pay them off**. When their supplies run low they storm the walls if they still have 1.4× our men, or lift the siege and go home. If the town's food runs out first (under 1½ a head), they come at the walls.
  - **The assault** is fought on lanes **wall, gate, wall**. Our men stand at the palisade and hold; archers shoot from the walls (+1.5 range, ×1.4). Attackers hit at a quarter less through the gate and at less than half up the ladders, and lose heart on the ladders; defenders holding the gate hit harder. Against a palisade, a small town's chances rise from "much stronger" to "about even".
  - Raids on a walled town take 40% as much and only burn what lies outside (a lost battle at home still breaks in).
  - **Watchtower** (village stage, 12 wood, no workers): a marching army is seen a day sooner.

### Enemies in the town [DECIDED 2026-12-25, built]
- **Marching in:** for the last ~45% of its march, the enemy army is drawn as a column three abreast, in its town's colour (Wulfstead red, Brackwater blue, Coldridge olive, Eastmere ochre), walking from the map edge along its road to its camp spot.
- **Siege camp:** out from the town toward its own road, past the palisade and the last buildings, on dry ground. It has four ridge tents round a fire and a banner in the town's colour, and the trees are cleared for it. Men mill round the fire, and one in seven paces as a sentry facing the walls.
- **Burning:** when the besiegers burn a building outside the ring, a party runs from the camp to strike at it, then runs back.
- **Raids:** raiders run in from the map edge to the building they fire, strike at it for ~10 s, then run off (30 s in all).
- Drawn on the main thread only (`render/army.ts`), with the villagers' figures in an iron cap and jerkin, carrying an axe. The sim keeps no positions for them, only `region.raidFx` (what was struck, and when).

### Barracks [DECIDED 2026-12-25, built]
- A town-stage building (7×5, cost 30). It holds 2 soldiers by default, up to 4.
- **Soldiers:** a ranked job in the Work list, taken from other work and paid a wage like any job. Only men aged 18–45 serve.
- **Their day:**
  - They drill in the yard all day, which adds +3 drill each turn. They are seasoned (40) within a season and hardened (80+) in about two.
  - About a third of turns are spent standing guard at a gate of the palisade.
- **In war:** they form their own **Men-at-arms** unit (warriors, quality from their drill, Shield wall unless their captain has a trait), first into the line. The levy is made from everyone else.

### Quarry and stone [DECIDED 2026-12-25, built]
- **Stone:** a new good from the **quarry** (town stage, 6×6, cost 10), worked by the new **Quarriers** job.
  - One cut gives 3 stone in 14 s, faster on high ground (pace 0.75–1.35).
  - The carters take it from the pile. Quarriers stop at 240 stone in store.
- **Uses:** stone walls, for now. The Goods page lists it under Fuel and iron.

### Stone walls [DECIDED 2026-12-25, built]
- **Building them:** a finished palisade can be **rebuilt in stone** (button on the palisade card and the Region page).
  - Cost: 0.5 stone a metre, set aside at once. For example, 157 stone for a 312 m ring.
  - Builders lay it at 2.4 work a metre (about a week). The stakes stand and defend until the stone is done.
  - When finished the palisade is renamed "Town walls".
  - Extending the ring also needs stone for the new stretch.
- **Look:** a stone curtain with merlons, laid from the main gate round, replacing the stakes as it goes. A round tower every ~30 m, and two gate towers with an arch at each gate.
- **In war:**
  - Climbing the wall: ×0.3 instead of ×0.45. At the gate: ×0.55 instead of ×0.75.
  - An army storms on arrival only if 3× ours (2.2× for stakes). When its supplies run low it assaults only if 1.8× ours (1.4× for stakes).
  - The battle is "the Assault on the Walls".

### Siege works [DECIDED 2026-12-25, built]
- **What they build:** each day of a siege the attackers make a set of ladders (up to 3). From day two, a **ram** (70% chance a day).
  - Both show in their camp. The Region page siege banner and the battle preview name them.
- **Ladders:** each set adds +0.05 to their climbing.
- **Ram:** ×1.35 at the gate, and our men lose the gate-holding bonus.
- **Overall:** a palisade with no gear is still about even against Brackwater. Stone with no gear: "we should carry the day". Stone against a ram and three ladders: "about even" again.
- **The gap they don't close:** a much bigger, better army still wins. In the test, Wulfstead's 14 against our 6-man levy won behind stone.

### Diplomacy, part 2 [DECIDED 2026-12-25, built]
- **Why they think it (12.4):** each town on the Region page lists what its opinion is made of.
  - Its ruler's traits, our faith, pacts, tribute, fealty, old grudges, and deeds it remembers for a few years.
  - A "lately" line covers the gap while the opinion drifts toward its target.
- **Meddling, ours (12.5):** two new envoy missions.
  - **Stir up their commons** (20 ◎): their unrest +25 or so.
  - **Back a rival for the seat** (45 ◎): only once their unrest is 40+. It succeeds more against a tyrant. On success a Fair or Generous ruler takes the seat, owes it to us (+20 opinion while they rule), and drops any war plan.
  - **Getting caught:** 20% (stirring) or 30% (a pretender), +15% against a Cunning ruler, −12% with a Cunning envoy, −5% with a Charming one. A caught envoy may also be seized.
  - **If caught:** opinion −18 and grudge +8 (stirring), or −30 and +15 (a pretender). A caught pretender plot often leads to war.
- **Meddling, theirs (12.5):** a Cunning or Greedy ruler with opinion under 25 may slip silver to our most resentful family.
  - The family gets +15 ◎ and favour −10. Unrest gains "Wulfstead's silver" (+6 a season while it lasts, up to 2 years).
  - A card offers three answers: send their men packing (they're affronted), win the family back for 15 ◎, or let it be.
- **Fealty:** a new term when a beaten town asks for peace.
  - For four years it pays 15% of its population in ◎ a season, and a third of its fighters march in all our wars.
  - It chafes (+4 unrest a season). It breaks the oath if in turmoil, stronger than our levy, or bitter (25% a season). A coup there also ends it.
- Defence-pact allies still come only when we are attacked.

### 12.8 Captives [DECIDED 2026-12-25, built]
- **Keeping them:** captives (2 or more) can be kept **bonded** (they work without wages) or as **free folk**.
  - They come as a family with their homeland's craft: Wulfstead smiths, Brackwater builders, Coldridge woodcutters, Eastmere bakers. The head starts at skill 40+.
  - With no empty house or zoned land, they lodge with the richest family and look for a plot once land is zoned.
- **Loyalty** (0–100, starts at 15), moved each season by:

  | Change | Reason |
  |---|---|
  | −5 | held in bond |
  | +1 | free |
  | +4 | each marriage into a town family |
  | +1 per child born in the town (up to +4) | children born here |
  | +3 | a devout member while we keep a priest |
  | +1 | fair wages |
  | +1 | poor relief |
  | +1 | the homeland is a friend |
  | −8 | at war with the homeland |

  - The family card shows it, with a **Free them from bond** button (+10).
  - At 80+, free, with the first generation gone, they become **townsfolk**.
- **Desertion:** captive men under 40 loyalty go over to their homeland in a war against it. They join its army and leave the town afterwards.
- **Restoration rising:** a captive family under 25 loyalty, 3+ years in town, with 2+ men, rises 15% of seasons.
  - **Put it down:** needs 1.5× their men. About 40% of their men die and the rest are bonded again; other captives' loyalty −10 and the homeland's grudge +8. If the levy is too few, they fight their way out.
  - **Let them go home:** they leave; the homeland is pleased.
  - **Make amends** (20 ◎): freed, +30 loyalty.

### 12.8 (original proposal)


- Double-edged: captives bring skills and knowledge from their homeland, but carry loyalty to it.
- Integration over generations (intermarriage, shared faith, fair treatment) reduces restoration risk; mistreatment or segregation raises it.
- A restoration coup is a special crisis: the captive families' descendants try to re-found their old realm, possibly taking part of your town with them.

## 13. Setting [PROPOSED]

- Start in the **Dark Ages** (after the collapse of a great empire).
- **Era span [DECIDED]:** starts in the Dark Ages and plays **through the whole medieval era**, compressed to **~400–500 in-game years** (see 7.1).
- [PROPOSED] A **fictional land inspired by** the Dark Ages, not real history (avoids real nations and religions; important for theocracy and heretic families).
- [PROPOSED] **Ruins of the fallen empire** hold lost knowledge (best stonework, aqueducts, metalwork) that the town rediscovers by salvaging and training specialists.

### 13.1 Era arc [PROPOSED]
| Era | Feel | Government focus | Economy focus |
|---|---|---|---|
| 1. Dark Ages | Collapse, survival, scattered settlements | Chieftain | Food, wood, salvaging ruins |
| 2. Late Dark Ages | Kingdoms forming, faith spreading, trade reviving | Lords, early councils, theocracy | First real production chains, rediscovered crafts |
| 3. Early medieval | Stone towns, charters, first castles | Lords, elected lords, councils | Rediscovered crafts become trades; markets and fairs |
| 4. High medieval | Cathedrals, guilds, booming trade | Guild councils, oligarchies, theocracy at its peak | Deep chains, specialist lineages, long-distance trade |
| 5. Late medieval | Crises: plague, famine, revolts, big wars | Assemblies, communes, tyrants rising from chaos | Economy under strain; survival of knowledge tested again |

- [PROPOSED] Eras advance through town development and rediscovered knowledge, not a fixed timer.
- [PROPOSED] Neighboring settlements advance through eras too.

### 13.2 Art style [PROPOSED: "grounded painterly"]

#### 13.2.1 The world (3D)
- **Realism comes from lighting, seasons, weather and terrain**: low sun, long shadows, firelight at dusk, snow building up, autumn color, rain and mist, mud paths worn by footsteps, trees moving in wind. At phone zoom this is what reads as "real", and it's mostly shader and lighting work, not bought assets.
- **Buildings and people slightly simplified**: clean shapes, soft painted-looking textures, no photo-scanned detail. Easier to keep cohesive, easier to make or adapt, runs better on phones.
- **Muted earthy palette with warm light**: firelight, candlelit windows and sunsets keep the Dark Ages warm rather than drab.

#### 13.2.2 Color tells the story
- Early eras: browns, greys, undyed wool.
- As dye works, glass and wealth arrive (11.9), color spreads: red cloaks, stained glass, painted shutters.
- A rich family's quarter is visible from a zoomed-out view. **The palette is a progress bar for the whole game.**

#### 13.2.3 Menus & screens (2D)
- **Illuminated-manuscript style** for the chronicle, family trees, villager portraits and the regional map. Flat illustration is cheap to keep consistent and gives the game a distinct identity.

#### 13.2.4 Keeping assets cohesive
- **One main asset family**: buy from a single creator or series wherever possible.
- **Unify in the engine**: one shared color palette for textures, consistent scale, and one lighting and color-grading setup (this does most of the work).
- **Retexture rather than accept**: keep a bought model's shape, repaint it in the palette.
- **Grey boxes first**: the prototype (16.1) uses placeholder shapes; assets are bought once the core loop is fun.

## 14. Ending [DECIDED: both]

- At the end of the medieval era the game presents **the chronicle**: the town's full history (notable villagers, ruling families, coups, wars, how long the town lasted) with a **legacy score** for comparing runs.
- The player can then **continue in endless mode**.

## 15. Open questions (master list)

- Time scale exact values (approach and starting numbers decided, section 7; tune in playtesting).
- Setting details (section 13.1).
- Combat exact numbers (section 12.6.11; tune in playtesting).

- Art style review (section 13.2).

## 16. Prototype notes (for later)

- Caleb wants to flesh out the design **before** building anything.
### 16.1 First prototype [DECIDED, built 2026-12-21]
- **Runs 3–5 years** (one year can't test generations), built around **one inheritance decision**.
- Scope:
  - 5 families; wheat → flour → bread; drawable roads and placeable buildings.
  - **One aging master baker.** 2–3 kids from different families (different traits) could apprentice. The player picks one.
  - **The master dies around year 3.** Bread quality and output depend on who was chosen, or whether anyone was.
  - **A neighbor wants bread.** Trade surplus or offer a marriage (small test of diplomacy and people as a resource).
  - Basic chronicle feed; tap villagers to inspect.
- **Judge it by:**
  1. Do I remember villagers' names after one session?
  2. Did the apprentice choice feel like it mattered when the master died?
  3. Did the town feel like it was growing, or like filling a grid?
  4. Do I want to play another year?
- If #2 lands, the generations pillar works and it's worth building on.
- **Built as specified**, with these details: 5-day seasons of ~1 min days at 1× (speeds up to 8×); villagers go inside buildings to work, store and fetch goods, and walk home at night; tapping a building shows construction / batch / field progress bars; a ⏭ skip-to-next-event button; generations (5.2.1) and the People panel (6.1); bread goes stale (35% a season) so it can't be hoarded; Eastmere asks for fine bread in autumn of Years 1, 3 and 4 (rewards: iron tools, seed grain, a family that settles) and for Wren Harrow's hand in Year 2; Bren weakens in autumn of Year 3 and dies during Year 4 (moved a year later when apprentices were slowed down). Round 2 (2026-12-22) added the tools chain (11.9.2), the well, cemetery and healer (11.11.3a), the Laws tab (5.2.1) and a grouped build bar (Homes & food / Wood & iron / Services). The three apprentice candidates trade off: Tilly (clever, frail), Osric (strong, slow learner, costs his family a field hand), Wren (steady, but Eastmere wants to marry her).

## 17. Lessons from earlier projects

- Fun has been the hard part on past prototypes. Prototype the core loop small and check whether it's fun before adding systems.
- Phone controls must be designed in from the start (earlier grid prototype felt bad on phone).
