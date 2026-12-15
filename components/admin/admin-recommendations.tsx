"use client";
import {useAdminBusinessEnvironment} from "./admin-business-environment";

/**
 * MBY Consulting - Administrative recommendation workspace.
 *
 * Read-only TEST data.
 * Explicit searches and bounded server-side pagination.
 * No recommendation mutation.
 * No browser persistence.
 */

import {
  useEffect,
  useState,
  type FormEvent,
} from "react";

import {
  formatDate,
  type Language,
  type Zone,
} from "@/lib/admin/preferences";

import type {
  RecommendationFilters,
  RecommendationListItem,
  RecommendationSummary,
  RecommendationStatus,
} from "@/lib/admin/admin-recommendations-db";

import AdminRecommendationDetail from
  "./admin-recommendation-detail";

const PAGE_SIZE = 10;

const statusCodes: RecommendationStatus[] = [
  "pending",
  "under_review",
  "approved",
  "published",
  "rejected",
  "withdrawn",
];

const statusLabels = {
  fr: {
    pending: "En attente",
    under_review: "En cours d'examen",
    approved: "Approuvée",
    published: "Publiée",
    rejected: "Rejetée",
    withdrawn: "Retirée",
  },
  en: {
    pending: "Pending",
    under_review: "Under review",
    approved: "Approved",
    published: "Published",
    rejected: "Rejected",
    withdrawn: "Withdrawn",
  },
};

type RecommendationPage = {
  code: "RECOMMENDATIONS_READY";
  summary: RecommendationSummary;
  items: RecommendationListItem[];
  totalMatches: number | null;
};

type LoadResult = {
  request: RecommendationFilters;
  data: RecommendationPage | null;
  error: string | null;
};

const initialFilters: RecommendationFilters = {
  search: "",
  status: "all",
  language: "all",
  limit: PAGE_SIZE,
  offset: 0,
};

function validCount(value: unknown): boolean {

  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );

}

/**
 * Validate the response envelope before rendering.
 * Detailed row validation is also performed server-side.
 */
function isRecommendationPage(
  value: unknown
): value is RecommendationPage {

  if (!value || typeof value !== "object") {
    return false;
  }

  const data = value as Record<string, unknown>;

  if (
    data.code !== "RECOMMENDATIONS_READY" ||
    !data.summary ||
    typeof data.summary !== "object" ||
    !Array.isArray(data.items) ||
    data.items.length > PAGE_SIZE ||
    (
      data.totalMatches !== null &&
      !validCount(data.totalMatches)
    )
  ) {
    return false;
  }

  const summary =
    data.summary as Record<string, unknown>;

  if (
    ![
      "total",
      "pending",
      "underReview",
      "approved",
      "published",
      "rejected",
      "withdrawn",
    ].every(key => validCount(summary[key]))
  ) {
    return false;
  }

  return data.items.every(item => {

    if (!item || typeof item !== "object") {
      return false;
    }

    return (
      typeof item.id === "string" &&
      typeof item.authorName === "string" &&
      typeof item.professionalRole === "string" &&
      (
        item.organizationName === null ||
        typeof item.organizationName === "string"
      ) &&
      (
        item.industrySector === null ||
        typeof item.industrySector === "string"
      ) &&
      (
        item.language === "fr" ||
        item.language === "en"
      ) &&
      statusCodes.includes(item.status) &&
      typeof item.createdAt === "string" &&
      Number.isFinite(Date.parse(item.createdAt)) &&
      typeof item.isPublished === "boolean"
    );

  });

}

/**
 * One request state shared by the overview and
 * recommendation workspace.
 */
export function useRecommendations(
  enabled: boolean,
  language: Language
) {

  const [request, setRequest] =
    useState<RecommendationFilters>(initialFilters);

  const [result, setResult] =
    useState<LoadResult | null>(null);

  useEffect(() => {

    if (!enabled) return;

    const controller = new AbortController();

    let disposed = false;

    async function load() {

      try {

        const response = await fetch(
          "/admin/api/recommendations/read/",
          {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            redirect: "error",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(request),
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(30_000),
            ]),
          }
        );

        if (disposed) return;

        const value: unknown = await response.json();

        if (disposed) return;

        if (response.status === 401) {

          window.location.replace(
            "/admin/login/?lang=" + language
          );

          return;

        }

        if (response.status === 409) {

          window.location.replace(
            "/admin/session/recover/?lang=" + language
          );

          return;

        }

        if (response.status === 403) {

          setResult({
            request,
            data: null,
            error: "PERMISSION_DENIED",
          });

          return;

        }

        if (
          !response.ok ||
          !isRecommendationPage(value)
        ) {

          throw new Error(
            "Invalid recommendation response"
          );

        }

        setResult({
          request,
          data: value,
          error: null,
        });

      } catch {

        if (disposed) return;

        setResult({
          request,
          data: null,
          error: "SERVICE_UNAVAILABLE",
        });

      }

    }

    void load();

    return () => {

      disposed = true;

      controller.abort();

    };

  }, [enabled, language, request]);

  const current =
    enabled && result?.request === request
      ? result
      : null;

  function applyFilters(
    filters: Pick<
      RecommendationFilters,
      "search" | "status" | "language"
    >
  ) {

    setRequest({
      ...filters,
      limit: PAGE_SIZE,
      offset: 0,
    });

  }

  function changePage(offset: number) {

    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100000
    ) {
      return;
    }

    setRequest(previous => ({
      ...previous,
      offset,
    }));

  }

  function reload() {

    setRequest(previous => ({
      ...previous,
    }));

  }

  return {
    request,
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: enabled && current === null,
    applyFilters,
    changePage,
    reload,
  };

}

type WorkspaceProps = {
  language: Language;
  zone: Zone;
  model: ReturnType<typeof useRecommendations>;
};

export default function AdminRecommendations({
  language,
  zone,
  model,
}: WorkspaceProps) {

  const environment=useAdminBusinessEnvironment();
 const fr = language === "fr";

  const labels = statusLabels[language];

  const [selectedId, setSelectedId] =
    useState<string | null>(null);

  const [search, setSearch] =
    useState(model.request.search);

  const [status, setStatus] =
    useState(model.request.status);

  const [originalLanguage, setOriginalLanguage] =
    useState(model.request.language);

  const data = model.data;

  const summary = data?.summary;

  const indicators = [
    {
      label: fr ? "Reçues" : "Received",
      value: summary?.total,
    },
    {
      label: fr ? "En attente" : "Pending",
      value: summary?.pending,
    },
    {
      label: fr ? "En cours d'examen" : "Under review",
      value: summary?.underReview,
    },
    {
      label: fr ? "Approuvées" : "Approved",
      value: summary?.approved,
    },
    {
      label: fr ? "Publiées" : "Published",
      value: summary?.published,
    },
    {
      label: fr ? "Rejetées / Retirées" : "Rejected / Withdrawn",
      value: summary
        ? summary.rejected + summary.withdrawn
        : undefined,
    },
  ];

  function submit(event: FormEvent<HTMLFormElement>) {

    event.preventDefault();

    model.applyFilters({
      search: search.trim(),
      status,
      language: originalLanguage,
    });

  }

  function reset() {

    setSearch("");
    setStatus("all");
    setOriginalLanguage("all");

    model.applyFilters({
      search: "",
      status: "all",
      language: "all",
    });

  }

  const items = data?.items ?? [];

  const offset = model.request.offset;

  const total = data?.totalMatches ?? null;

  const canGoNext =
    total !== null &&
    offset + items.length < total &&
    offset + PAGE_SIZE <= 100000;

  if (selectedId !== null) {

    return (
      <AdminRecommendationDetail
        key={selectedId}
        submissionId={selectedId}
        language={language}
        zone={zone}
        onBack={() => {
          setSelectedId(null);
          model.reload();
        }}
        onChanged={model.reload}
      />
    );

  }

  return (
    <section
      className="adm-recommendation-workspace"
      aria-label={
        fr
          ? "Gestion des recommandations"
          : "Recommendation management"
      }
    >

      <div className="adm-rec-indicators">

        {indicators.map(indicator => (
          <article
            className="adm-card"
            key={indicator.label}
          >
            <h2>{indicator.label}</h2>

            <div className="adm-number">
              {indicator.value ?? "—"}
            </div>

          </article>
        ))}

      </div>

      <article className="adm-card">

        <div className="adm-rec-heading">

          <h2>
            {fr
              ? "Liste des recommandations"
              : "Recommendation list"}
          </h2>

          <button
            type="button"
            className="adm-rec-button"
            disabled={model.loading}
            onClick={model.reload}
          >
            {fr ? "Actualiser" : "Refresh"}
          </button>

        </div>

        <form
          className="adm-rec-filters"
          onSubmit={submit}
        >

          <div>
            <label htmlFor="adm-rec-search">
              {fr ? "Rechercher" : "Search"}
            </label>

            <input
              id="adm-rec-search"
              type="search"
              value={search}
              maxLength={120}
              autoComplete="off"
              placeholder={
                fr
                  ? "Nom, fonction, organisation..."
                  : "Name, role, organization..."
              }
              onChange={event =>
                setSearch(event.target.value)
              }
            />
          </div>

          <div>
            <label htmlFor="adm-rec-status">
              {fr ? "Statut" : "Status"}
            </label>

            <select
              id="adm-rec-status"
              value={status}
              onChange={event =>
                setStatus(
                  event.target.value as
                    RecommendationFilters["status"]
                )
              }
            >

              <option value="all">
                {fr ? "Tous les statuts" : "All statuses"}
              </option>

              {statusCodes.map(code => (
                <option value={code} key={code}>
                  {labels[code]}
                </option>
              ))}

            </select>
          </div>

          <div>
            <label htmlFor="adm-rec-language">
              {fr ? "Langue originale" : "Original language"}
            </label>

            <select
              id="adm-rec-language"
              value={originalLanguage}
              onChange={event =>
                setOriginalLanguage(
                  event.target.value as
                    RecommendationFilters["language"]
                )
              }
            >

              <option value="all">
                {fr ? "Toutes" : "All"}
              </option>

              <option value="fr">Français</option>

              <option value="en">English</option>

            </select>
          </div>

          <div className="adm-rec-filter-actions">

            <button
              type="submit"
              className="adm-rec-button adm-rec-primary"
            >
              {fr ? "Appliquer" : "Apply"}
            </button>

            <button
              type="button"
              className="adm-rec-button"
              onClick={reset}
            >
              {fr ? "Réinitialiser" : "Reset"}
            </button>

          </div>

        </form>

        {model.loading && (
          <p role="status">
            {fr
              ? `Chargement des données Supabase ${environment === "test" ? "Test" : "Production"}...`
              : `Loading Supabase ${environment === "test" ? "Test" : "Production"} data...`}
          </p>
        )}

        {model.error && (
          <p role="alert" className="adm-rec-error">

            {model.error === "PERMISSION_DENIED"
              ? fr
                ? "Vous ne disposez pas de la permission requise."
                : "You do not have the required permission."
              : fr
                ? "Les données sont temporairement indisponibles."
                : "Data is temporarily unavailable."}

          </p>
        )}

        {data && (
          <>

            <div
              className="adm-rec-table-scroll"
              tabIndex={0}
              role="region"
              aria-label={
                fr
                  ? "Tableau des recommandations"
                  : "Recommendation table"
              }
            >

              <table className="adm-rec-table">

                <thead>
                  <tr>
                    <th scope="col">
                      {fr ? "Auteur / Fonction" : "Author / Role"}
                    </th>

                    <th scope="col">
                      {fr ? "Organisation / Secteur" : "Organization / Industry"}
                    </th>

                    <th scope="col">
                      {fr ? "Langue" : "Language"}
                    </th>

                    <th scope="col">
                      {fr ? "Réception" : "Received"}
                    </th>

                    <th scope="col">
                      {fr ? "Statut" : "Status"}
                    </th>

                    <th scope="col">
                      {fr ? "Action" : "Action"}
                    </th>

                  </tr>
                </thead>

                <tbody>

                  {items.map(item => (

                    <tr key={item.id}>

                      <td>
                        <strong>{item.authorName}</strong>
                        <small>{item.professionalRole}</small>
                      </td>

                      <td>
                        {item.organizationName ??
                          item.industrySector ??
                          "—"}
                      </td>

                      <td>
                        {item.language.toUpperCase()}
                      </td>

                      <td>
                        {formatDate(
                          item.createdAt,
                          language,
                          zone
                        )}
                      </td>

                      <td>

                        <span
                          className={
                            "adm-rec-status adm-rec-" +
                            item.status
                          }
                        >
                          {labels[item.status]}
                        </span>

                        {item.status === "published" &&
                          !item.isPublished && (

                            <small className="adm-rec-error">
                              {fr
                                ? "Publication non confirmée"
                                : "Publication not confirmed"}
                            </small>

                          )}

                      </td>

                      <td>

                        <button
                          type="button"
                          className="adm-rec-button"
                          onClick={() =>
                            setSelectedId(item.id)
                          }
                        >
                          {fr ? "Consulter" : "View"}
                        </button>

                      </td>

                    </tr>

                  ))}

                  {items.length === 0 && (
                    <tr>

                      <td colSpan={6}>

                        {offset > 0
                          ? fr
                            ? "Page vide. Revenez à la page précédente."
                            : "Empty page. Return to the previous page."
                          : fr
                            ? "Aucune recommandation correspondante."
                            : "No matching recommendations."}

                      </td>

                    </tr>
                  )}

                </tbody>

              </table>

            </div>

            <div className="adm-rec-pagination">

              <span aria-live="polite">

                {items.length > 0
                  ? (offset + 1) + "–" +
                    (offset + items.length)
                  : "0"}

                {" / "}

                {total ?? "—"}

              </span>

              <div className="adm-rec-filter-actions">

                <button
                  type="button"
                  className="adm-rec-button"
                  disabled={offset === 0}
                  onClick={() =>
                    model.changePage(
                      Math.max(0, offset - PAGE_SIZE)
                    )
                  }
                >
                  {fr ? "Précédent" : "Previous"}
                </button>

                <button
                  type="button"
                  className="adm-rec-button"
                  disabled={!canGoNext}
                  onClick={() =>
                    model.changePage(
                      offset + PAGE_SIZE
                    )
                  }
                >
                  {fr ? "Suivant" : "Next"}
                </button>

              </div>

            </div>

          </>
        )}

        <p className="adm-rec-notice">

          {fr
            ? `Supabase ${environment === "test" ? "Test" : "Production"} — gestion administrative sécurisée.`
            : `Supabase ${environment === "test" ? "Test" : "Production"} — secure administrative management.`}

        </p>

      </article>

    </section>
  );

}
