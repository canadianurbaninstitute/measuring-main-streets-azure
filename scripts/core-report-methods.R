#!/usr/bin/env Rscript
# ==============================================================================
# Canada's Core Report: methods in R
#
# Re-creates, in R, the calculations behind the explorer at /core-report so the
# data team can check them and change them. It reads the same three CSVs the
# page reads and writes every result to CSV, so any number on the page can be
# traced to a row here.
#
#   Rscript scripts/core-report-methods.R [data_dir] [out_dir]
#
# Needs: readr, dplyr, tidyr, purrr, stringr (ggplot2 is optional: it draws a
# picture of the map). Run it from the repository root.
#
# WHAT IT DOES                                  WHERE IT LIVES ON THE SITE
#   1. Builds every measure for each downtown   coreCensus.js, coreMetrics.js
#      (the census variables, plus
#      growth and the calculated shares)
#   2. Ranks measures by their link to growth,  coreAnalysis.js growthLinks()
#      for all downtowns, the case study
#      cities, and each size group (the site
#      always shows the all-downtown ranking)
#   3. Finds each downtown's closest matches    coreAnalysis.js similarDowntowns()
#   4. Maps all downtowns by PCA                coreAnalysis.js profileMap()
#   5. Tests how well the profile predicts      coreAnalysis.js growthModel()
#      growth (partial least squares)
#
# OUTPUT (out_dir, default output/core-report-methods)
#   measures.csv              every measure, with how it is scaled and whether
#                             it is "size-adjacent" (left out of profiles)
#   measure_values.csv        every downtown's value on every measure (2021)
#   growth_links.csv          Spearman correlation with growth, by scope
#   growth_links_by_size.csv  the same within each size group
#   similar_downtowns.csv     closest matches for the anchors set below
#   pca_scores.csv            each downtown's position on the map
#   pca_loadings.csv          how strongly each measure pushes along each axis
#   pca_summary.csv           share of the differences each axis carries
#   pca_map.png               a picture of the map (if ggplot2 is installed)
#   pca_by_size_*.csv         the same PCA fitted on each size group alone
#   growth_model_scores.csv   each downtown's predicted growth rank, and its actual
#   growth_model_drivers.csv  how strongly each measure pushes the prediction
#   growth_model_summary.csv  cross-validated fit, by number of components
#
# WHERE A METHOD IS A CHOICE, IT IS A PARAMETER BELOW. Change a value here to
# see what it does; to change the site, change the matching constant named in
# the comment, in src/routes/core-report/.
# ==============================================================================

suppressPackageStartupMessages({
  library(readr)
  library(dplyr)
  library(tidyr)
  library(purrr)
  library(stringr)
})

args <- commandArgs(trailingOnly = TRUE)

# ------------------------------------------------------------------------------
# 0. Parameters
# ------------------------------------------------------------------------------
PARAMS <- list(
  data_dir = if (length(args) >= 1) args[1] else "src/routes/lib/data/coredata",
  out_dir  = if (length(args) >= 2) args[2] else "output/core-report-methods",

  # Growth is the change in downtown residents from the first year to the latest
  # (2006 to 2026), and only exists for downtowns with figures in both years
  # (coreCities.csv, column dt_years). Every figure is taken as given; the ones
  # flagged with a * on the site (dt_flags, cma_flags) are not removed here.

  # Two measures are only correlated across at least this many downtowns.
  # coreAnalysis.js: MIN_PAIR
  min_pair = 12,

  # A measure must have values for this share of the downtowns being analysed
  # to be included (growth is always kept). coreAnalysis.js: measureTable()
  min_share_table = 0.5,   # growth ranking and closest matches
  min_share_map   = 0.8,   # the PCA map

  # A correlation closer to zero than noise_factor / sqrt(n) cannot be told from
  # chance. coreAnalysis.js: noiseFloor()
  noise_factor = 2,

  # Closest matches. coreAnalysis.js: similarDowntowns(); SimilarDowntowns.svelte
  growth_linked_measures = 8,   # measures used by the "growth-linked" match
  n_peers                = 8,   # matches listed
  shared_share           = 0.7, # share of the measures two downtowns must share
  min_shared             = 3,   # ...and never fewer than this
  z_clip                 = 3,   # z-scores are capped at +/- this

  # The PCA map keeps downtowns with at least this share of its measures.
  map_min_measures_share = 0.8,

  # A size group gets its own PCA only with at least this many downtowns; below
  # it the axes are mostly noise. +page.svelte: MIN_FIT
  min_fit = 10,

  # Growth model. coreAnalysis.js: PLS_MAX_COMPONENTS. The number of components
  # (1 up to this) is the one with the best leave-one-out fit.
  pls_max_components = 3,
  # Shuffles for the chance check below (R only; the site does not run it).
  permutations = 200,
  permutation_seed = 1,

  # Downtown residents (latest census) at which each larger size group starts.
  # coreMetrics.js: SIZE_BREAKS
  size_breaks = c(3000, 10000, 30000),
  size_labels = c("small", "medium", "large", "veryLarge"),

  # Downtowns to list matches for. (The site now draws matches from all downtowns;
  # the case study scope is still produced here for comparison.)
  anchors = c("hamilton", "halifax", "calgary")
)

# The case study cities (Vancouver has no row in the current data). coreMetrics.js: CASE_STUDY_KEYS
CASE_STUDY_KEYS <- c(
  "stjohns", "halifax", "moncton", "montreal", "ottawa", "gatineau", "toronto",
  "hamilton", "london", "winnipeg", "saskatoon", "lethbridge", "calgary",
  "edmonton", "vancouver", "woodbuffalo", "princegeorge", "charlottetown",
  "whitehorse", "northbay"
)

dir.create(PARAMS$out_dir, recursive = TRUE, showWarnings = FALSE)

# ------------------------------------------------------------------------------
# 1. Read the data (coreCensus.js)
# ------------------------------------------------------------------------------
# "" and "NA" are missing, never zero.
read_core <- function(file) {
  read_csv(file.path(PARAMS$data_dir, file), na = c("", "NA"),
           show_col_types = FALSE, progress = FALSE)
}

cities    <- read_core("coreCities.csv")     # one row per downtown
series    <- read_core("coreSeries.csv")     # city x variable x census year
variables <- read_core("coreVariables.csv")  # what each variable is

census_years <- series |>
  names() |>
  str_match("^v_(\\d{4})_dt$") |>
  (\(m) sort(as.integer(m[, 2])))() |>
  na.omit() |>
  as.integer()
first_year  <- min(census_years)
latest_year <- max(census_years)

# Key for a variable: "indicator|variable_name"  (coreCensus.js: variableKey)
variables <- variables |> mutate(vkey = paste(indicator, variable_name, sep = "|"))

# Downtown values at their most recent (v_now_dt: the latest year where its
# figures are usable and the variable is in it, else the last census), one column
# per variable. A "percent"
# variable holds a share (0-100); a "value" variable holds a count or an average.
now_col    <- "v_now_dt"
latest_col <- paste0("v_", latest_year, "_dt")
first_col  <- paste0("v_", first_year, "_dt")

wide <- series |>
  inner_join(variables |> select(id, vkey), by = c("variable" = "id")) |>
  select(city, vkey, value = all_of(now_col)) |>
  pivot_wider(names_from = vkey, values_from = value)
raw <- cities |> select(key) |> left_join(wide, by = c("key" = "city"))
n_cities <- nrow(cities)

col_of <- function(indicator, variable) {
  key <- paste(indicator, variable, sep = "|")
  if (key %in% names(raw)) raw[[key]] else rep(NA_real_, n_cities)
}

# ------------------------------------------------------------------------------
# 2. Growth, size group (coreCensus.js, coreMetrics.js)
# ------------------------------------------------------------------------------
population_latest <- col_of("Population", "Population")

# Growth, in percent, first year to latest, only where both years have a usable
# downtown figure (a shorter span would not be comparable). coreCensus.js: GROWTH
pop_var_id <- variables$id[variables$vkey == "Population|Population"]
population_first <- series |>
  filter(variable == pop_var_id) |>
  select(city, pop_first = all_of(first_col)) |>
  (\(d) d$pop_first[match(cities$key, d$city)])()
has_year <- \(year) str_detect(paste0(" ", cities$dt_years, " "), paste0(" ", year, " "))
population_last <- series |>
  filter(variable == pop_var_id) |>
  select(city, pop_last = all_of(latest_col)) |>
  (\(d) d$pop_last[match(cities$key, d$city)])()
growth <- ifelse(has_year(first_year) & has_year(latest_year) &
                   !is.na(population_first) & population_first > 0 & !is.na(population_last),
                 (population_last / population_first - 1) * 100, NA_real_)

# Size group from latest downtown residents. coreMetrics.js: sizeOf()
size_group <- ifelse(
  is.na(population_latest), NA_character_,
  PARAMS$size_labels[1 + vapply(population_latest,
                                \(p) sum(PARAMS$size_breaks <= p), numeric(1))]
)

# ------------------------------------------------------------------------------
# 3. Every measure (coreMetrics.js METRICS and coreCensus.js THEMES)
# ------------------------------------------------------------------------------
slug <- function(x) {
  x |> str_to_lower() |> str_replace_all("[^a-z0-9]+", "-") |> str_replace_all("^-|-$", "")
}

# A census share added up across several variables of one indicator; missing if
# any part is missing. coreMetrics.js: share()
share_of <- function(indicator, ...) {
  parts <- list(...)
  mat <- sapply(parts, \(v) col_of(indicator, v))
  mat <- matrix(mat, nrow = n_cities)
  values <- ifelse(rowSums(is.na(mat)) == 0, rowSums(mat), NA_real_)
  list(values = values,
       sources = if (length(parts) == 1) paste(indicator, parts[[1]], sep = "|") else character())
}
count_of <- function(indicator, variable) {
  list(values = col_of(indicator, variable),
       sources = paste(indicator, variable, sep = "|"))
}

# format: "int" counts, "money", "pct" shares, "change" growth.
# scale: how the measure is put on an even footing before z-scoring: log10 for
# counts, none for shares and averages.
headline <- list(
  list(key = "growth", label = "Population growth", format = "change", scale = "lin",
       m = list(values = growth, sources = character())),
  list(key = "population", label = "Population", format = "int", scale = "log",
       m = count_of("Population", "Population")),
  list(key = "income", label = "Employment income", format = "money", scale = "lin",
       m = count_of("Employment Income", "Average Employment Income FTFY")),
  list(key = "rented", label = "Renters", format = "pct", scale = "lin",
       m = share_of("Dwelling Tenure", "Renter")),
  list(key = "carfree", label = "Car-free commuting", format = "pct", scale = "lin",
       m = share_of("Commute Mode", "Public Transit", "Walk", "Bike")),
  list(key = "diversity", label = "Visible minority", format = "pct", scale = "lin",
       m = share_of("Visible Minority", "Visible Minorities")),
  list(key = "recentImmigrants", label = "Recent immigrants", format = "pct", scale = "lin",
       m = share_of("Recent Immigration and NPR", "Recent Immigrant last 5 years")),
  list(key = "movers", label = "Moved in last 5 years", format = "pct", scale = "lin",
       m = share_of("Mobility", "Non migrants", "Internal migrants", "External migrants")),
  list(key = "youngAdults", label = "Aged 25 to 34", format = "pct", scale = "lin",
       m = share_of("Age", "Age 25 to 29", "Age 30 to 34")),
  list(key = "onePerson", label = "One-person households", format = "pct", scale = "lin",
       m = share_of("Household Size", "Household Size: 1 person")),
  list(key = "apartments", label = "Apartments", format = "pct", scale = "lin",
       m = share_of("Dwelling Type",
                    "Apartment in a building that has fewer than five storeys",
                    "Apartment in a building that has five or more storeys")),
  list(key = "newbuild", label = "Built in last 10 years", format = "pct", scale = "lin",
       m = share_of("Dwelling Construction", "Built in previous 5 years",
                    "Built 6 to 10 years earlier"))
)

# Every other census variable is offered too, unless a headline measure already
# reads exactly that one variable. Plainer names for the long occupation groups.
plain_label <- c(
  "Occupation|Legislation and Senior Management" = "Management",
  "Occupation|Business Finance and Administration" = "Business & admin",
  "Occupation|Natural and Applied Science" = "Sciences",
  "Occupation|Health Occupations" = "Health",
  "Occupation|Education Law, Community, and Government" = "Education, law & government",
  "Occupation|Arts Culture and Sport" = "Art & culture",
  "Occupation|Sales and Services" = "Sales & service",
  "Occupation|Trades and Transport" = "Trades & transport",
  "Occupation|Natural resources and Agriculture" = "Natural resources",
  "Occupation|Manufacturing and Utilities" = "Manufacturing"
)
headline_sources <- unlist(map(headline, ~ .x$m$sources))

# The site lists variables theme by theme, indicator by indicator, in the order
# they first appear in coreVariables.csv; keep that order.
variables <- variables |>
  mutate(theme_i = match(theme, unique(theme)),
         ind_i = match(paste(theme, indicator), unique(paste(theme, indicator)))) |>
  arrange(theme_i, ind_i, row_number())

variable_measures <- pmap(variables, function(...) {
  v <- list(...)
  if (v$vkey %in% headline_sources) return(NULL)
  values <- raw[[v$vkey]]
  if (is.null(values) || all(is.na(values))) return(NULL)  # no downtown has it
  is_share  <- identical(v$field, "percent")
  is_income <- str_detect(v$variable_name, regex("average", TRUE)) &&
    str_detect(v$variable_name, regex("income|value|rent", TRUE))
  prefix <- paste0(v$indicator, ": ")
  label <- if (v$vkey %in% names(plain_label)) plain_label[[v$vkey]] else
    if (str_starts(v$variable_name, fixed(prefix))) str_sub(v$variable_name, nchar(prefix) + 1) else
      v$variable_name
  full <- if (str_detect(str_to_lower(label), fixed(str_to_lower(v$indicator)))) label else
    paste0(v$indicator, ": ", label)
  list(key = paste0(slug(v$indicator), "--", slug(v$variable_name)),
       label = full,
       format = if (is_share) "pct" else if (is_income) "money" else "int",
       scale = if (is_share || is_income) "lin" else "log",
       m = list(values = values, sources = character()))
}) |> compact()

all_measures <- c(headline, variable_measures)
measures <- tibble(
  key    = map_chr(all_measures, "key"),
  label  = map_chr(all_measures, "label"),
  format = map_chr(all_measures, "format"),
  scale  = map_chr(all_measures, "scale")
) |>
  # Raw counts mostly say how big a downtown is, so profiles left
  # for "character" leave them out, and growth, which they are tested against.
  # coreAnalysis.js: isSizeAdjacent()
  mutate(size_adjacent = format == "int" | key == "growth",
         # Measures that are growth by another name (new construction,
         # population): they correlate with growth almost by definition.
         # coreAnalysis.js: overlapsGrowth()
         overlaps_growth = key %in% c("population", "newbuild") |
           str_starts(key, fixed("dwellings--")) |
           str_starts(key, fixed("dwelling-construction--")))

# Cities x measures, latest census, downtown values.
V <- do.call(cbind, map(all_measures, ~ .x$m$values))
colnames(V) <- measures$key
rownames(V) <- cities$key
V[!is.finite(V)] <- NA

write_csv(measures |> mutate(n_with_values = colSums(!is.na(V))),
          file.path(PARAMS$out_dir, "measures.csv"))
write_csv(as_tibble(V, rownames = "city") |> mutate(size_group = size_group, .after = city),
          file.path(PARAMS$out_dir, "measure_values.csv"))

# ------------------------------------------------------------------------------
# 4. Which measures to analyse for a set of downtowns (coreAnalysis.js measureTable)
# ------------------------------------------------------------------------------
# Keeps measures that at least `min_share` of the downtowns have; growth is
# always kept because only some downtowns have it and it is the point.
measure_table <- function(idx, min_share = PARAMS$min_share_table,
                          min_cities = PARAMS$min_pair) {
  needed <- max(min_cities, ceiling(length(idx) * min_share))
  have <- colSums(!is.na(V[idx, , drop = FALSE]))
  measures$key[have >= needed | measures$key == "growth"]
}

# ------------------------------------------------------------------------------
# 5. What moves with growth (coreAnalysis.js growthLinks)
# ------------------------------------------------------------------------------
# Spearman rank correlation of each measure with growth, across the downtowns
# that have both. Spearman = Pearson's r on the ranks (ties share the average
# rank), so a few huge downtowns or runaway growth rates cannot drive it.
growth_links <- function(idx) {
  keys <- setdiff(measure_table(idx), "growth")
  g <- V[idx, "growth"]
  map_dfr(keys, function(k) {
    x <- V[idx, k]
    ok <- !is.na(x) & !is.na(g)
    n <- sum(ok)
    rho <- if (n >= PARAMS$min_pair) suppressWarnings(cor(x[ok], g[ok], method = "spearman")) else NA_real_
    tibble(key = k, rho = rho, n = n)
  }) |>
    # A group with too few downtowns gives no rows at all: keep the columns.
    (\(d) bind_rows(tibble(key = character(), rho = numeric(), n = integer()), d))() |>
    filter(!is.na(rho)) |>
    left_join(measures |> select(key, label, overlaps_growth), by = "key") |>
    # Below this, the link cannot be told from chance for this many downtowns.
    mutate(noise_floor = PARAMS$noise_factor / sqrt(n),
           above_noise = abs(rho) >= noise_floor) |>
    arrange(desc(abs(rho))) |>
    mutate(rank = row_number(), .before = 1)
}

all_idx  <- seq_len(n_cities)
case_idx <- which(cities$key %in% CASE_STUDY_KEYS)
scopes <- list(all = all_idx, case = case_idx)

links_by_scope <- imap(scopes, ~ growth_links(.x))
write_csv(bind_rows(links_by_scope, .id = "scope"),
          file.path(PARAMS$out_dir, "growth_links.csv"))

# The same, within each size group. Splitting all the downtowns (not just the
# case study cities, which are too few). Small and medium downtowns mostly have
# no growth figure, so most of their rows are empty.
by_size <- map_dfr(PARAMS$size_labels, function(s) {
  idx <- which(size_group == s)
  growth_n <- sum(!is.na(growth[idx]))
  links <- growth_links(idx)
  if (nrow(links) == 0) {
    return(tibble(size_group = s, downtowns = length(idx), with_growth = growth_n))
  }
  links |> mutate(size_group = s, downtowns = length(idx), with_growth = growth_n, .before = 1)
})
write_csv(by_size, file.path(PARAMS$out_dir, "growth_links_by_size.csv"))

# ------------------------------------------------------------------------------
# 6. z-scores and closest matches (coreAnalysis.js zScores, similarDowntowns)
# ------------------------------------------------------------------------------
# Each measure is put on its scale (log10 for counts, nothing for shares), then turned into a z-score across the downtowns being
# analysed: how many standard deviations a downtown sits from the typical one,
# capped at +/- z_clip so one extreme value cannot dominate. The standard
# deviation is the population one (divide by n, as the site does).
to_scale <- function(x, scale) {
  switch(scale,
         lin = x,
         sqrt = sqrt(pmax(x, 0)),
         log = log10(pmax(x, 1)))
}

z_scores <- function(idx, keys) {
  out <- sapply(keys, function(k) {
    t <- to_scale(V[idx, k], measures$scale[measures$key == k])
    present <- t[!is.na(t)]
    m <- mean(present)
    s <- sqrt(sum((present - m)^2) / length(present))
    if (s == 0) ifelse(is.na(t), NA_real_, 0)
    else pmax(-PARAMS$z_clip, pmin(PARAMS$z_clip, (t - m) / s))
  })
  matrix(out, nrow = length(idx), dimnames = list(cities$key[idx], keys))
}

# The downtowns closest to `anchor` in profile. Distance is the root-mean-square
# gap in z-scores over the measures both downtowns have (at least shared_share
# of those matched on). `closeness` compares a match's distance with the
# anchor's median distance to every downtown: 1 = identical, 0 = no closer than
# a typical downtown. `gap_*` are the two measures where the pair differs most.
similar_downtowns <- function(anchor, idx, keys) {
  Z <- z_scores(idx, keys)
  a <- match(anchor, rownames(Z))
  if (is.na(a) || length(keys) < 2) return(NULL)
  needed <- max(PARAMS$min_shared, ceiling(length(keys) * PARAMS$shared_share))

  rows <- map(setdiff(seq_len(nrow(Z)), a), function(c) {
    ok <- !is.na(Z[a, ]) & !is.na(Z[c, ])
    if (sum(ok) < needed) return(NULL)
    diff <- Z[c, ok] - Z[a, ok]
    top <- order(-abs(diff))[1:min(2, length(diff))]
    tibble(peer = rownames(Z)[c], shared = sum(ok),
           distance = sqrt(mean(diff^2)),
           gap1 = names(diff)[top[1]], gap1_z = diff[top[1]],
           gap2 = names(diff)[top[2]], gap2_z = diff[top[2]])
  }) |> compact() |> bind_rows()
  if (nrow(rows) == 0) return(NULL)

  sorted <- sort(rows$distance)
  typical <- sorted[floor(length(sorted) / 2) + 1]
  rows |>
    arrange(distance) |>
    slice_head(n = PARAMS$n_peers) |>
    mutate(rank = row_number(), closeness = pmax(0, pmin(1, 1 - distance / typical)),
           typical_distance = typical, compared = nrow(rows), .before = 1)
}

similar_all <- map_dfr(names(scopes), function(scope) {
  idx <- scopes[[scope]]
  table_keys <- measure_table(idx)
  # Growth-linked measures come from the ranking across ALL downtowns (module 01
  # always reads all of them); a measure this scope lacks is skipped.
  growth_keys <- links_by_scope$all |>
    filter(!overlaps_growth, key %in% table_keys) |>
    slice_head(n = PARAMS$growth_linked_measures) |> pull(key)
  profile_keys <- setdiff(table_keys,
                          measures$key[measures$size_adjacent])
  map_dfr(PARAMS$anchors, function(anchor) {
    map_dfr(list(growth = growth_keys, profile = profile_keys), function(keys) {
      similar_downtowns(anchor, idx, keys)
    }, .id = "match_on") |>
      mutate(scope = scope, anchor = anchor, .before = 1)
  })
}) |>
  left_join(cities |> select(key, peer_name = name, peer_province = province),
            by = c("peer" = "key")) |>
  mutate(peer_growth_pct = growth[match(peer, cities$key)],
         anchor_growth_pct = growth[match(anchor, cities$key)])
write_csv(similar_all, file.path(PARAMS$out_dir, "similar_downtowns.csv"))

# ------------------------------------------------------------------------------
# 7. A map of every downtown by PCA (coreAnalysis.js profileMap)
# ------------------------------------------------------------------------------
# Profile = z-scores of every measure that at least min_share_map of all the
# downtowns have, minus the size-adjacent ones. PCA finds the direction along
# which downtowns differ most (axis 1) and the next, at right angles (axis 2).
# A downtown's position is its score on the two. Fitted on ALL downtowns so a
# downtown keeps its place however many are on show.
map_keys <- setdiff(measure_table(all_idx, PARAMS$min_share_map),
                    measures$key[measures$size_adjacent])
Zm <- z_scores(all_idx, map_keys)
p <- length(map_keys)

# Keep downtowns with at least map_min_measures_share of the measures.
kept <- rowSums(!is.na(Zm)) >= ceiling(p * PARAMS$map_min_measures_share)
Zk <- Zm[kept, , drop = FALSE]

# Centre each measure on the kept downtowns; a missing value counts as typical.
X <- sweep(Zk, 2, colMeans(Zk, na.rm = TRUE))
X[is.na(X)] <- 0
n <- nrow(X)
cov_m <- crossprod(X) / (n - 1)
eig <- eigen(cov_m, symmetric = TRUE)
total_variance <- sum(diag(cov_m))

# Three axes: the page draws the first two flat and all three in its 3D view.
vectors <- eig$vectors[, 1:3, drop = FALSE]
for (j in 1:3) {
  # Orient each axis so its strongest measure points to the positive side.
  if (vectors[which.max(abs(vectors[, j])), j] < 0) vectors[, j] <- -vectors[, j]
}
scores <- X %*% vectors

pca_scores <- tibble(
  key = rownames(X),
  pc1 = scores[, 1],
  pc2 = scores[, 2],
  pc3 = scores[, 3]
) |>
  left_join(cities |> select(key, name, province), by = "key") |>
  mutate(size_group = size_group[match(key, cities$key)],
         case_study = key %in% CASE_STUDY_KEYS,
         population = population_latest[match(key, cities$key)])
write_csv(pca_scores, file.path(PARAMS$out_dir, "pca_scores.csv"))

pca_loadings <- map_dfr(1:3, function(j) {
  tibble(axis = j, key = map_keys, loading = vectors[, j]) |>
    left_join(measures |> select(key, label), by = "key") |>
    arrange(desc(abs(loading))) |>
    mutate(rank = row_number(), .before = 3)
})
write_csv(pca_loadings, file.path(PARAMS$out_dir, "pca_loadings.csv"))

pca_summary <- tibble(
  axis = 1:3,
  share_of_differences = eig$values[1:3] / total_variance,
  measures = p,
  downtowns_on_map = n,
  downtowns_left_off = n_cities - n
)
write_csv(pca_summary, file.path(PARAMS$out_dir, "pca_summary.csv"))

if (requireNamespace("ggplot2", quietly = TRUE)) {
  library(ggplot2)
  pic <- ggplot(pca_scores, aes(pc1, pc2)) +
    geom_hline(yintercept = 0, linetype = "dotted") +
    geom_vline(xintercept = 0, linetype = "dotted") +
    geom_point(aes(size = sqrt(population), colour = size_group, shape = case_study),
               alpha = 0.8) +
    scale_shape_manual(values = c(`FALSE` = 16, `TRUE` = 8), guide = "none") +
    geom_text(data = filter(pca_scores, case_study), aes(label = name),
              size = 2.8, vjust = -1, check_overlap = TRUE) +
    coord_equal() +
    guides(size = "none") +
    labs(x = sprintf("Axis 1 (%.0f%% of the differences)", 100 * pca_summary$share_of_differences[1]),
         y = sprintf("Axis 2 (%.0f%% of the differences)", 100 * pca_summary$share_of_differences[2]),
         colour = "Size group", title = "Where every downtown sits (PCA of census profile)") +
    theme_minimal()
  ggsave(file.path(PARAMS$out_dir, "pca_map.png"), pic, width = 9, height = 6.5, dpi = 150)
}


# ------------------------------------------------------------------------------
# 7b. The same map, fitted on one size group at a time (+page.svelte: mapFits)
# ------------------------------------------------------------------------------
# Small, medium, large and very large downtowns may differ along different
# lines, so each group is also given its own PCA. A group needs min_fit
# downtowns (the small group has too few). Fewer downtowns than measures makes
# the axes less stable, so each axis's share is set beside what shuffling every
# measure independently across the group's downtowns gives (the 95th percentile
# of `permutations` shuffles): a share well above it is structure, not chance.
# `cosine_with_all_*` is how closely the axis points the same way as each
# all-downtown axis (1 = identical direction), on the measures both used.
pca_group <- function(idx, shuffle = FALSE) {
  keys <- setdiff(measure_table(idx, PARAMS$min_share_map, PARAMS$min_fit),
                  measures$key[measures$size_adjacent])
  Z <- z_scores(idx, keys)
  if (shuffle) Z <- apply(Z, 2, sample)
  kept <- rowSums(!is.na(Z)) >= ceiling(length(keys) * PARAMS$map_min_measures_share)
  Zk <- Z[kept, , drop = FALSE]
  X <- sweep(Zk, 2, colMeans(Zk, na.rm = TRUE))
  X[is.na(X)] <- 0
  cov_g <- crossprod(X) / (nrow(X) - 1)
  eig_g <- eigen(cov_g, symmetric = TRUE)
  vec <- eig_g$vectors[, 1:2, drop = FALSE]
  for (j in 1:2) if (vec[which.max(abs(vec[, j])), j] < 0) vec[, j] <- -vec[, j]
  list(keys = keys, X = X, vectors = vec, scores = X %*% vec,
       share = eig_g$values[1:2] / sum(diag(cov_g)))
}

set.seed(PARAMS$permutation_seed)
size_pca <- list()
for (g in PARAMS$size_labels) {
  idx <- which(size_group == g)
  if (length(idx) < PARAMS$min_fit) next
  fit <- pca_group(idx)
  null_shares <- replicate(PARAMS$permutations, pca_group(idx, shuffle = TRUE)$share)
  both <- intersect(fit$keys, map_keys)
  cosine <- function(a, b) abs(sum(a * b)) / sqrt(sum(a^2) * sum(b^2))
  size_pca[[g]] <- list(
    fit = fit, idx = idx, null_95 = apply(null_shares, 1, quantile, probs = 0.95),
    cosine = sapply(1:2, \(j) sapply(1:2, \(k)
      cosine(setNames(fit$vectors[, j], fit$keys)[both], setNames(vectors[, k], map_keys)[both])))
  )
}

write_csv(map_dfr(names(size_pca), function(g) {
  f <- size_pca[[g]]
  tibble(size_group = g, downtowns = length(f$idx), measures = length(f$fit$keys),
         axis = 1:2, share_of_differences = f$fit$share,
         shuffled_95th_percentile = unname(f$null_95),
         # f$cosine[k, j]: the group's axis j against all-downtown axis k.
         cosine_with_all_axis1 = f$cosine[1, ], cosine_with_all_axis2 = f$cosine[2, ])
}), file.path(PARAMS$out_dir, "pca_by_size_summary.csv"))

write_csv(map_dfr(names(size_pca), function(g) {
  f <- size_pca[[g]]
  map_dfr(1:2, \(j) tibble(size_group = g, axis = j, key = f$fit$keys,
                            loading = f$fit$vectors[, j]) |>
            left_join(measures |> select(key, label), by = "key") |>
            arrange(desc(abs(loading))) |> mutate(rank = row_number(), .before = 4))
}), file.path(PARAMS$out_dir, "pca_by_size_loadings.csv"))

write_csv(map_dfr(names(size_pca), function(g) {
  f <- size_pca[[g]]
  tibble(size_group = g, key = rownames(f$fit$X), pc1 = f$fit$scores[, 1],
         pc2 = f$fit$scores[, 2]) |>
    left_join(cities |> select(key, name, province), by = "key")
}), file.path(PARAMS$out_dir, "pca_by_size_scores.csv"))

# ------------------------------------------------------------------------------
# 8. Can the profile predict growth? (coreAnalysis.js growthModel)
# ------------------------------------------------------------------------------
# Partial least squares (PLS) with one outcome: growth rank, as a percentile
# among the downtowns that have a growth figure. Where PCA (section 7) finds the
# directions along which profiles differ most, PLS finds the directions that
# best line up with growth. Profile = the map's measures minus the ones that are
# growth seen from another side (new homes built, dwelling counts).
#
# Every prediction is made without that downtown's own growth: leave-one-out for
# downtowns with a figure, the model fitted on all of them for the rest. The
# fit reported (Q2) is therefore a test, not a fit to the same data.
pls_keys <- setdiff(map_keys, measures$key[measures$overlaps_growth])
Zp <- z_scores(all_idx, pls_keys)
pp <- length(pls_keys)
scored <- rowSums(!is.na(Zp)) >= ceiling(pp * PARAMS$map_min_measures_share)
train <- which(scored & !is.na(growth))
n_train <- length(train)
pct <- (rank(growth[train], ties.method = "average") - 0.5) / n_train * 100

# NIPALS for one outcome. X (downtowns x measures) and y are already centred.
# Each component is the direction in X that best lines up with what is left of
# y; its effect is taken off both and the next is found on the remainder.
pls_fit <- function(X, y, ncomp) {
  W <- P <- matrix(0, ncol(X), ncomp)
  Q <- numeric(ncomp)
  for (c in seq_len(ncomp)) {
    w <- as.vector(crossprod(X, y))
    len <- sqrt(sum(w^2))
    w <- w / (if (len == 0) 1 else len)
    t <- as.vector(X %*% w)
    tt <- sum(t^2)
    if (tt == 0) tt <- 1
    p <- as.vector(crossprod(X, t)) / tt
    q <- sum(y * t) / tt
    X <- X - outer(t, p)
    y <- y - q * t
    W[, c] <- w; P[, c] <- p; Q[c] <- q
  }
  list(W = W, P = P, Q = Q)
}

# Centred outcome predicted for centred rows of X, using the first ncomp components.
pls_predict <- function(m, X, ncomp) {
  X <- as.matrix(X)
  out <- numeric(nrow(X))
  for (c in seq_len(ncomp)) {
    t <- as.vector(X %*% m$W[, c])
    out <- out + m$Q[c] * t
    X <- X - outer(t, m$P[, c])
  }
  out
}

# Centre on the means of the downtowns a model is fitted on; a missing value
# counts as typical (0).
centre_on <- function(rows, fit_on) {
  X <- sweep(Zp[rows, , drop = FALSE], 2, colMeans(Zp[fit_on, , drop = FALSE], na.rm = TRUE))
  X[is.na(X)] <- 0
  X
}

# Leave-one-out folds: the centred measures depend only on who is left in, not on
# growth, so they are built once and reused for the shuffles below.
folds <- map(seq_len(n_train), function(i) {
  list(X = centre_on(train[-i], train[-i]), held = centre_on(train[i], train[-i]))
})

# Fit each fold on an outcome y; return the centred prediction for the downtown
# left out, for 1..ncomp components, plus each fold's model.
loo <- function(y, ncomp) {
  fits <- map(seq_len(n_train), function(i) {
    ym <- mean(y[-i])
    list(model = pls_fit(folds[[i]]$X, y[-i] - ym, ncomp), mean = ym)
  })
  predicted <- sapply(seq_len(ncomp), function(k) {
    sapply(seq_len(n_train), function(i) {
      fits[[i]]$mean + pls_predict(fits[[i]]$model, folds[[i]]$held, k)
    })
  })
  list(fits = fits, predicted = matrix(predicted, n_train, ncomp))
}
# Q2: the share of the outcome's spread predicted for downtowns left out.
q2_of <- function(predicted, y) 1 - sum((y - predicted)^2) / sum((y - mean(y))^2)

cv <- loo(pct, PARAMS$pls_max_components)
growth_fits <- tibble(
  components = seq_len(PARAMS$pls_max_components),
  q2  = apply(cv$predicted, 2, q2_of, y = pct),
  rho = apply(cv$predicted, 2, function(p) cor(p, pct, method = "spearman"))
)
best_k <- growth_fits$components[which.max(growth_fits$q2)]

# The model on all downtowns with a figure, used for the downtowns without one.
y_mean <- mean(pct)
full_model <- pls_fit(centre_on(train, train), pct - y_mean, best_k)
held_out <- cv$predicted[, best_k]
others <- setdiff(which(scored), train)
predicted_pct <- c(held_out, y_mean + pls_predict(full_model, centre_on(others, train), best_k))
rows_scored <- c(train, others)

# The model is a straight-line fit, so a downtown more extreme than any it learned
# from can score past the ends of the scale (Vaughan comes out above 100). The raw
# output is kept as model_score; predicted_percentile is held between 0 and 100.
growth_scores <- tibble(
  key = cities$key[rows_scored],
  model_score = predicted_pct,
  predicted_percentile = pmin(100, pmax(0, predicted_pct)),
  actual_growth_pct = growth[rows_scored],
  actual_percentile = pct[match(rows_scored, train)],
  predicted_without_seeing_growth = TRUE,
  had_growth_figure = rows_scored %in% train
) |>
  left_join(cities |> select(key, name, province), by = "key") |>
  mutate(size_group = size_group[match(key, cities$key)],
         case_study = key %in% CASE_STUDY_KEYS)
write_csv(growth_scores, file.path(PARAMS$out_dir, "growth_model_scores.csv"))

# What the prediction leans on: the change in predicted percentile for a
# one-standard-deviation rise in a measure (the model's response to a unit
# vector), and how often its direction holds when each downtown is dropped.
unit_response <- function(m) {
  sapply(seq_len(pp), function(j) pls_predict(m, matrix(as.numeric(seq_len(pp) == j), 1), best_k))
}
coef_full <- unit_response(full_model)
coef_folds <- sapply(cv$fits, function(f) unit_response(f$model))   # measures x folds
growth_drivers <- tibble(
  key = pls_keys,
  coefficient = coef_full,
  stable = rowMeans(sign(coef_folds) == sign(coef_full))
) |>
  left_join(measures |> select(key, label), by = "key") |>
  arrange(desc(abs(coefficient))) |>
  mutate(rank = row_number(), .before = 1)
write_csv(growth_drivers, file.path(PARAMS$out_dir, "growth_model_drivers.csv"))

# Is the fit more than chance? Shuffle growth among the downtowns and repeat the
# leave-one-out test. (R only; the site does not run it.)
set.seed(PARAMS$permutation_seed)
null_q2 <- replicate(PARAMS$permutations, {
  q2_of(loo(sample(pct), best_k)$predicted[, best_k], pct)
})
growth_summary <- growth_fits |>
  mutate(chosen = components == best_k,
         measures = pp, downtowns_with_growth = n_train,
         downtowns_scored = length(rows_scored),
         downtowns_left_off = n_cities - length(rows_scored),
         shuffled_q2_median = median(null_q2),
         shuffled_q2_95th = unname(quantile(null_q2, 0.95)))
write_csv(growth_summary, file.path(PARAMS$out_dir, "growth_model_summary.csv"))

# ------------------------------------------------------------------------------
# 9. Summary: figures to eyeball against the page
# ------------------------------------------------------------------------------
message("\nDowntowns: ", n_cities, " | measures: ", nrow(measures),
        " | with a growth figure: ", sum(!is.na(growth)))
message("Size groups: ",
        paste(PARAMS$size_labels, table(factor(size_group, PARAMS$size_labels)),
              sep = " = ", collapse = ", "))
message("\nStrongest links to growth, all downtowns (hiding growth-by-another-name):")
print(links_by_scope$all |> filter(!overlaps_growth) |> slice_head(n = 8) |>
        select(rank, label, rho, n), n = 8)
message("\nPCA map: ", p, " measures, ", n, " downtowns; the three axes carry ",
        paste0(round(100 * pca_summary$share_of_differences, 1), "%", collapse = ", "),
        " of the differences.")
for (g in names(size_pca)) {
  f <- size_pca[[g]]
  message("PCA, ", g, " downtowns only: ", length(f$idx), " downtowns, ", length(f$fit$keys),
          " measures; axes carry ", paste0(round(100 * f$fit$share, 1), "%", collapse = " and "),
          " (shuffled 95th percentile ", paste0(round(100 * f$null_95, 1), "%", collapse = " and "), ").")
}
message("\nGrowth model: ", pp, " measures, ", n_train, " downtowns with growth, ",
        best_k, " components. Held-out Q2 = ", round(growth_fits$q2[best_k], 3),
        ", rank correlation = ", round(growth_fits$rho[best_k], 3),
        " (shuffled growth: Q2 median ", round(median(null_q2), 2),
        ", 95th percentile ", round(unname(quantile(null_q2, 0.95)), 2), ").")
message("\nWrote results to ", normalizePath(PARAMS$out_dir))
