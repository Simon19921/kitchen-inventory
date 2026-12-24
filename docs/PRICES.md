# Price sources (M8)

Research done 2026-12-18, before building M8 (Development Plan §7, step 1). Order of preference
(owner addition 2026-12-18): (a) an official API or data feed whose terms allow this use; (b) an
aggregator's API or feed whose terms allow it; (c) the store's online flyer or grocery site,
where its terms and robots rules allow automated reading; (d) otherwise manual price entry
(owner decision 2026-12-18: "Respect it, manual price").

## Result: manual prices for all four stores

| Store | (a) Official API | (b) Aggregator | (c) Robots rules and terms | Source chosen |
| --- | --- | --- | --- | --- |
| **Métro** (metro.ca) | None public | Flipp: see below | `robots.txt` disallows the search pages (`*keywords=*`, `*free-text=*`, `*filter=*`, `*page=*`, the flyer parameters). Terms of use (metro.ca/en/terms-of-use): "Use of our Site is limited to personal, non-commercial use", and "You may not use the Site for purposes other than the purposes set out in these Terms." | **Manual** |
| **Super C** (superc.ca, Metro Inc.) | None public | Flipp: see below | The site answers automated clients with a Cloudflare challenge ("Just a moment…", HTTP 403), even for `robots.txt`. The terms page can't be read without a browser challenge. A site that blocks robots at the door is a clear "no". | **Manual** |
| **Maxi** (maxi.ca, Loblaw) | None public. The site's own product and price API (`api.pcexpress.ca`) has a `robots.txt` that allows only Googlebot: `User-agent: * Disallow: /` | Flipp: see below | `maxi.ca/robots.txt` doesn't block search pages, but those pages are built in the browser from `api.pcexpress.ca`, which disallows every robot. The terms page loads by script (couldn't be read here). | **Manual** |
| **IGA** (iga.net, Sobeys) | None public | Flipp: see below | Akamai answers "Access Denied" (HTTP 403) to automated clients, even for `robots.txt` and the terms page. | **Manual** |

**Flipp (flyer aggregator, all four banners).** No public developer API: its developer documentation
is behind a partner login (Flipp works with retailers and media partners). The endpoints its app
uses (`backflipp.wishabi.com`) are undocumented and only used by unofficial scrapers; using them
would be reading a private API without permission. Its terms page (corp.flipp.com) is not
reachable from this environment; it would be the next thing to read if the owner wants to ask
Flipp for partner access. **Not used.**

**What this means.** No store offers a source we may read automatically, so, following the owner's
choice, every store is **manual price entry** (Plan §7 step 6). The M8 "Done when" test ("prices
from at least three of Métro, Super C, Maxi and IGA") can't be met by fetching. It is met with
prices typed by hand. Flagged to the owner.

## Owner's leads, December 2026 (owner request 2026-12-18: "is the price comparison supposed to work?")

**Short answer.** Until then Price Check never looked prices up: they were typed by hand. Since 2026-12-18 it can also show **GroceryPulse's prices** for about 95 common foods (see the next section). The leads, read on 2026-12-18 (search engines first, then the services' own sites once the owner allowed them):

| Source | What it is | Québec stores | Free? | Allowed? | Verdict |
| --- | --- | --- | --- | --- | --- |
| **GroceryPulse** (grocerypulse.ca) | Prices of about 95 common foods, read weekly from the chains' public websites, per city (16 cities, Montréal and Québec among them) | Maxi, IGA, Provigo, Giant Tiger, Voilà, Wholesale Club (Montréal, 2026-12-18). **Not Metro or Super C** (see below) | The shopper compare API is free, no key | Terms §4: free, read-only use to "let an AI assistant or other software compare grocery prices for you"; no bulk copying or rebuilding a database | **Yes: used** |
| Apify actor `sunny_eternity/canada-grocery-price-comparison` | A scraper run on Apify | No: Loblaws, Superstore, No Frills, Save-On-Foods, PriceSmart, T&T | No: about $50 per 1,000 searches (Apify's monthly free credit covers about 100) | Reads store sites the stores don't open to apps: against the owner's rule to follow each site's rules | No |
| Instacart Developer Platform | Shoppable recipe and list pages hosted by Instacart | Retailers in Canada | Free | The public API returns no prices, only a link to Instacart; prices need the Partner API (Instacart's review) | No (unless Instacart approves a partner app) |
| DoorDash (Drive, Marketplace) | Delivery booking; catalogs for approved retailers | n/a | n/a | Drive has no product prices; the catalog APIs are for retailers, "not open-access" | No |
| GroceryPulse data API (paid plans) | Bulk data for businesses | Same | No: about $1,250 to $2,500 USD a month | Yes | No (the free compare API is enough) |
| Savvi Prices (savviprices.com) | A paid front for the Apify scraper above (16 chains, Maxi and Provigo among them) | Some | No | Same scraping question as Apify | No |
| OpenPriceEngine (openpricengine.com) | International price data | No clear Canadian coverage | No free plan seen | Unknown | No |
| HuntPrice (huntprice.ca) | Listed in an API directory | Unknown | Listed as free | n/a | No: its `/api` answers "not found" |
| **Statistics Canada, table 18-10-0245-01** | Monthly average retail prices for 110 foods, from the retailers' own checkout data | Province averages (not per store) | Free, Open Government Licence | Yes: official open data | **Yes, for an expected price per food** |
| Open Prices (Open Food Facts) | Prices typed by volunteers, public API, ODbL licence | Few in Québec | Free | Yes | Maybe later, as a second source |

**Plugins and connectors.** The Claude plugin and connector directories have Apify (general scraping) and Instacart (search products, fill a cart). A plugin or connector only helps Claude while it works; the app itself would call a public API from a server function, so the API's own terms decide.

**Owner's fallback (an expected price per food).** Not needed for now: GroceryPulse gives real chain prices per store for the common foods. Statistics Canada's monthly province averages stay the option for an expected price of foods GroceryPulse doesn't follow, kept in the app like the shelf-life table and updated by a script each month.

### GroceryPulse in Price Check (built 2026-12-18)

- **Optional**: Price Check has a "Where the prices come from" card with a **city** list (16 cities). With no city, nothing is sent and prices are typed by hand as before.
- **What is sent**: the city and one GroceryPulse product number per list item that matches one of its foods (`GET https://grocerypulse.ca/api/shopper/compare?city=…&items=…`), straight from the phone (the API allows any website, `access-control-allow-origin: *`). Never the list, the household or the account. The privacy notice says so.
- **Matching**: each list line is matched to a product by its English or French name, whole words only, the longest name first ("chicken thighs" before "chicken", "lait d'avoine" before "lait"; accents, plurals and "œ" handled). A line with no match (saffron) has no online price. Neither has a name that only looks like a product: "petit lait" (whey), "jaune d'œuf", "petits pains", "petit beurre".
- **What is shown**: for Metro, Super C, Maxi and IGA, the chain's price in that city, its size (for the price per kg or L), the sale flag and the date GroceryPulse read it ("City estimate for the chain, read on Dec 17 (GroceryPulse)"), with a link to the product page when GroceryPulse gives one. It is the chain's usual price in the city, not a quote from your store: the screen says so. A price typed by hand at a store wins over the online price for that store.
- **Fair use**: each product is asked once a day per phone (kept on the phone for the day, in-flight requests shared), so a list of 15 foods is at most 15 small requests a day. No price goes to the shared database (Spec rule). Signing out clears them.
- **Behind the interface**: `apps/web/src/lib/grocerypulse.ts` (product table, matching, requests) and `onlineSource` in `apps/web/src/lib/prices.ts`; the manual source is unchanged. Swapping GroceryPulse for another source changes only these.
- **Content Security Policy**: `connect-src` allows `https://grocerypulse.ca` only.

Sources: [GroceryPulse API docs](https://grocerypulse.ca/api/docs), [Apify actor](https://apify.com/sunny_eternity/canada-grocery-price-comparison), [Instacart developer platform](https://company.instacart.com/business/developers), [Instacart developer terms](https://docs.instacart.com/developer_platform_api/guide/terms_and_policies/developer_terms), [DoorDash integration options](https://developer.doordash.com/en-US/docs/marketplace/retail/about/integration_options), [DoorDash Drive requirements](https://developer.doordash.com/en-US/docs/drive/overview/integration_requirements), [HuntPrice listing](https://apis.io/providers/huntprice-ca/), [Statistics Canada monthly average retail prices](https://www.statcan.gc.ca/o1/en/node/2146), [Open Prices API](https://openfoodfacts.github.io/open-prices/guides/API/).

## How it is built

- **A price source per store, behind one interface** (`apps/web/src/lib/prices.ts`,
  `PriceSource.findProducts(query)`, returning name, size, price, unit price, sale flag, source
  and time). Today each store uses the manual source (the prices typed on this phone). A store
  that one day allows reading (a partner API, an official feed) gets its own source in its own
  file, and nothing else changes.
- **Prices stay on the phone** (browser storage), never in the shared database (Spec rule). Each
  phone has its own prices; a price typed on one phone isn't seen on the other.
- **Prices are remembered per store and per item name**, so the next time "Milk 2% 4 L" is on the
  list its prices come back. A price shows the date it was typed; after 14 days it is marked as
  possibly out of date (a sale price after 7 days, the life of a weekly flyer). Prices older than 90 days are forgotten.
- **The chains compared** (no prices, no addresses since 2026-12-20) are shared: More → Stores,
  a tick list of the chains the app has prices for. Each household starts with Metro, Super C,
  Maxi and IGA; Provigo, Giant Tiger, Wholesale Club and Voilà can be ticked.
- **Each chain's website** opens from the price screen so the user can check the flyer by hand.
- **Flyer scan (2026-12-20):** the person photographs a paper flyer page or takes screenshots of the
  chain's online flyer, and the AI (`read-flyer`, behind `AIProvider`) reads the deals for the
  list; the kept ones are sale prices on the phone until the flyer's last day. The person fetches
  the page, as a shopper does; no site is read by the app. This is how Metro and Super C prices
  get in quickly while no source publishes them.
- **Price history (2026-12-20):** the phone keeps the last 8 prices per item and chain for a year,
  for the usual price, the saving and the last price paid.

## Store addresses (removed 2026-12-20)

The owner asked for chains only, without addresses. The `store_chains` migration removes the
address column; the owner's nearest Metro address, set on the hosted database only, goes with it.

## Sources read

- `https://www.metro.ca/robots.txt`, `https://www.maxi.ca/robots.txt`, `https://api.pcexpress.ca/robots.txt`,
  `https://flipp.com/robots.txt`, `https://backflipp.wishabi.com/robots.txt` (2026-12-18).
- `https://www.metro.ca/en/terms-of-use` (2026-12-18).
- `https://www.superc.ca/robots.txt` and `https://www.iga.net/robots.txt`: refused (HTTP 403).
- Web searches for official or partner APIs (Flipp, Loblaw/PC Express, Metro): none public.

## Metro and Super C (owner request 2026-12-18: "GroceryPulse … gives me prices for IGA and Maxi, but not Super C and Metro")

**GroceryPulse's answer (2026-12-21).** They reproduced both errors and confirmed the store keys are right. Metro appears in their wider website basket, but they can't tie its prices to the requested city, so the comparison API leaves Metro out in Montréal and Québec City (`uncertain_location`). Super C isn't covered in either city (`store_not_in_city`). No date for either change. They suggest omitting `stores` and filtering the chains in the app, which the app already does (an unavailable chain doesn't block the rest, and a chain they add later shows up on its own). When results are shown, they ask for a link to GroceryPulse.ca, the price dates, the missing items, and the figures labelled as city-level chain estimates. Done in the app on 2026-12-21: each online price reads "City estimate for the chain, read on <date> (GroceryPulse)"; the Summary says online prices are city-level estimates per chain, with the dates under each price and "—" for no price, and links to GroceryPulse.ca; a shared plan marks those prices with * and credits GroceryPulse.ca with its link.

**Estimates from your own prices (owner idea 2026-12-21).** The owner asked whether Metro and Super C prices could be estimated from other cities, using how far they sit from Maxi and IGA there. Checked on 2026-12-21: GroceryPulse has **no Metro or Super C prices in any of its 16 cities** (Ottawa and Toronto list Giant Tiger, FreshCo, No Frills, Superstore, Loblaws, Sobeys…), so there is nothing to carry over. The same idea works with the household's own prices instead (`apps/web/src/lib/priceEstimates.ts`): this store's latest regular prices on the phone (typed or from receipts, not sale or flyer prices, at most 180 days old, the 12 most recent) are compared with a followed chain's online price for the same foods (by the kg or litre when both sizes are known). When at least 3 foods agree within 20 % of their middle ratio, and most foods agree, a missing price is that chain's online price times the middle ratio, shown as “≈ $10.89” with “Estimate: your prices here run about 5 % under Maxi's (3 foods compared)”. Estimates count in the totals and the plan (marked ≈), never open in the price form as a typed price, and stay on the phone. The extra GroceryPulse requests are the same daily product requests (one per food, kept for the day, at most 12 per store).

**Why they are missing.** Not the app: GroceryPulse itself returns no Metro or Super C prices for Québec cities. Asking it for 10 common foods on 2026-12-18 returned Maxi, IGA, Provigo, Giant Tiger, Voilà and Wholesale Club in Montréal, and Maxi, IGA, Giant Tiger and Wholesale Club in Québec City. Its list of banners has `metro` (followed in Ontario) and no `superc`. The app text and README no longer say GroceryPulse covers them.

**Every source checked for Metro and Super C, 2026-12-18:**

| Source | Metro | Super C | Free? | Within the site's rules? | Verdict |
| --- | --- | --- | --- | --- | --- |
| metro.ca product pages, read by the app's server | Yes, online prices | n/a | Yes | `robots.txt` allows product pages, but they answer **HTTP 403** to an automated reader (bot protection); search pages are disallowed; terms: "personal, non-commercial use" of the site | No: the site turns robots away |
| superc.ca | n/a | Flyer only (no online grocery) | Yes | Cloudflare challenge for every automated request, even `robots.txt` | No |
| Flipp (backflipp.wishabi.com, the endpoint its app uses) | **Flyer deals** | **Flyer deals** | Yes | A test search ("lait", the owner's postal code) returned Super C and Metro deals. `robots.txt` doesn't block it, but it is an undocumented private API, there is no public API, and Flipp's terms forbid robots, spiders and putting its content in a database (terms page couldn't be read here; per two independent readings) | No, unless the owner accepts it (question below) |
| Apify actor `gratifying_graph/canada-grocery-deals` | Flyer deals | Flyer deals | Yes in practice: about $1 per 1,000 deals, inside Apify's $5 monthly free credit | It reads Flipp for you: the same terms question as Flipp, plus an Apify account and key | No, unless the owner accepts it |
| Apify actor `zaiq/metro-canada-scraper` | Metro's **Instacart** prices (can differ from the shelf) | No | Unknown | Scrapes Instacart, whose terms forbid it | No |
| Apify `sunny_eternity/canada-grocery-price-comparison`, Savvi Prices | No | No | No | Scraping | No |
| OpenPriceEngine | No Canadian chains seen | No | No free plan seen | Unknown | No |

**What works within the rules, built or planned:**
- **Receipts** (owner request 2026-12-18, next on the list): a photo of the receipt's list of items gives the real prices paid at that store, Super C and Metro included. They can fill Price Check's typed prices on the phone (never the shared database), which is the most accurate source there is for the stores you actually use.
- **This week's flyer**: Price Check can open the store's own flyer page in the browser, so a sale price is typed in a few seconds.
- Statistics Canada's monthly averages, as before, for an expected price.

**Owner decision (2026-12-18): "Leave Flipp out."** Flipp's flyer data is not used, directly or through Apify (the Apify actors only run scrapers of Flipp, Instacart or the store sites, so they carry the same rules). Super C and Metro prices come from typed prices and receipt scans.


## Leads from an AI search answer (owner request 2026-12-20: "investigate this")

Checked on 2026-12-20:

| Lead | What it is | Verdict |
| --- | --- | --- |
| GroceryPulse's Montréal basket shows Metro | True on its website. Its API now knows the `metro` and `superc` keys, but a Montréal request for Metro answers `excludedStores: metro, reason "uncertain_location"` (it can't tell which stores the prices come from), and Super C answers `store_not_in_city` in Montréal and Québec. | Nothing to change: the app already maps `metro` and `superc`, so their prices show in Price Check by themselves on the day GroceryPulse includes them. Re-checked 2026-12-20: same answers (Metro `uncertain_location`, Super C `store_not_in_city` in Montréal and Québec). **The owner wrote to GroceryPulse support on 2026-12-20** to ask whether Metro and Super C will be included. |
| CartBrain (cartbrain.ca) | A meal-planner and grocery-budget app (Moncton) that shows local flyer deals. No public API. | Not a data source. |
| Kaso, "Grocery Tracker" | No such Québec app or service could be found. | Nothing to use. |
| `Wingjam/metro-inc-mcp` (MIT) | A tool for your own Super C or Metro online cart. It passes Cloudflare by imitating a Chrome browser (`curl_cffi` impersonation), needs your Moi ID login cookies, and says datacenter networks get challenged. | No: it gets past the sites' bot protection (against the owner's rule to follow each site's rules), and the app's server runs in a datacenter. |
| Flipp endpoints (`dam.flippenterprise.net`, `backflipp.wishabi.com`) | Flyer deals for all four chains. | No: owner decision 2026-12-18, "Leave Flipp out." |
| `pcexpress-mcp-server`, `voila-sdk` | Unofficial clients of the Maxi (PC Express) and Voilà site APIs. | No: `api.pcexpress.ca/robots.txt` disallows every robot; Maxi, IGA and Voilà prices already come from GroceryPulse. |

### The suggested `pricingMatcher.ts` and local proxy (same answer, 2026-12-20)

It merges flyer deals with store shelf prices and compares them by unit price. The app has no flyer or Metro, Super C shelf feed to merge (see above), and a phone app has no "local proxy": a proxy on the app's server would be the same robot the sites turn away. What it does that the app already does: Price Check's `unitPrice` reads "4 L", "500 g", "6 x 355 mL", "1,5 kg", "2 unités" and compares stores by price per kg, litre or unit, only when every store's size is of the same kind. Taken from it: spelled-out units (litre, livre, lbs, gr, kilo, gram…). Not taken, with the reasons:
- Its final sort mixes $/100 g, $/100 mL, $/unit and plain prices in one list, so a 1 L carton and a 454 g block are ranked against each other.
- Its "today" is the UTC date, so after 19:00 in Québec a flyer ending that day already counts as expired.
- A shelf price without a fetch time counts as fresh forever.
- Name matching ignores numbers under two digits: "Lait 2 %" and "Lait 3,25 %" both reduce to "lait" and match.

### The suggested `shelfFetchers.ts` and `metro_fetch.py` (same answer, 2026-12-20)

Not used; it breaks the owner's rule to follow each site's rules:
- **Metro and Super C:** a Python helper imitates Chrome's TLS handshake (`curl_cffi`) "to avoid 403 blocks", which is getting past the sites' bot protection, and it calls the search URL with `?filter=`, which metro.ca's `robots.txt` disallows (`*filter=*`).
- **Maxi:** it copies the `x-apikey` out of the browser's DevTools to call `api.pcexpress.ca`, whose `robots.txt` disallows every robot; the answer itself says Akamai blocks plain requests.
- **IGA (Voilà):** an undocumented JSON URL copied from DevTools; IGA and Voilà prices already come from GroceryPulse, within its terms.
- **It can't run for the app anyway:** it is a plugin for Vite's development server, plus a Python process, on one computer. The live app is a static site on Cloudflare and its server functions run on Supabase (Deno), where neither exists.
