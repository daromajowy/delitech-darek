import { reconcileDali } from './dali';
import { Layers, SunMoon, SlidersHorizontal, Waypoints, FileText, GraduationCap } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import {
  ApiError,
  businessData,
  loadProject,
  request,
  saveProject,
  session,
  panelUrl,
  isDemo,
} from "./api";
import { Brand, Icon, Modal, Tool } from './components';
import { normalizeProject, detachDocument, exampleProject, newProject, issues, uid, type Project } from './model';
import { updateSceneTrials } from './scene-trials';
import { WallPickerProvider } from './WallPicker';
import { ProjectFlow } from './ProjectFlow';
import { roomChecks, updateRoomChecks } from './floors';
import { PlannerAssistant } from './PlannerAssistant';
import { Training } from './TrainingDialog';
import type { GuideActivity, MarkActivity } from './guide-progress';
import { useTraining } from './useTraining';
import { steps, type Destination } from './assistant';
import { ProjectAccess, useBackofficeAccess } from './ProjectAccess';
import { ProjectHistory } from './ProjectHistory';
import './improvements.css';
import { ProjectDetails } from './ProjectDetails';
import { Handoff } from './Handoff';
import { StudioLogo } from './StudioLogo';
import { prepareStudioLogo } from './studio-logo';
import { ThemeSwitch, usePlannerTheme } from './PlannerTheme';
import { PlanAppearanceProvider } from './PlanAppearance';
import { LayerContext } from './LayerContext';
import { PlanLayers } from './InstallationFields';
import { layers, type Layer } from './installation';
import './plan-actions.css';
import { RoomDocuments, dxfSource } from './RoomDocuments';
import { roomFloor } from './floors';
import './architecture.css';
import { Reviews } from './ProjectReviews';
import { reconcile } from './architecture';

const reviewId = new URLSearchParams(location.search).get('review');

const stageIcons = [Layers, SunMoon, SlidersHorizontal, Waypoints, FileText];
type ProjectRow = Pick<
  Project,
  "id" | "name" | "studio" | "revision" | "updatedAt"
> & { submissionCount?: number; submissions?: Project["submissions"] };
const downloadJson = (p: Project) =>
  download(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
    `${p.name.replace(/[^\p{L}\d_-]/gu, "_")}.json`,
  );
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function App() {
  const appearance = usePlannerTheme();
  const helpNavigation = useRef<((to: Destination) => void) | null>(null);
  const [project, setProject] = useState<Project | null>(null),
    [ready, setReady] = useState(false),
    [step, setStep] = useState(0);
  const [isAdmin,setIsAdmin] = useState(false);
  const [exported,setExported] = useState(0);
  const [activity, setActivity] = useState<GuideActivity>({});
  const markActivity = React.useCallback<MarkActivity>(key => {
    setActivity(previous => previous[key] ? previous : { ...previous, [key]: true });
  }, []);
  const [trainingStep,setTrainingStep] = useState<number|null>();
  const [checkFloor,setCheckFloor] = useState<{id:string}>();
  const access = useBackofficeAccess(project?.id, isAdmin);
  const [projects, setProjects] = useState<ProjectRow[]>([]),
    [showProjects, setShowProjects] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [authExpired, setAuthExpired] = useState(false),
    [paused, setPaused] = useState(false);
  const [roomId, setRoomId] = useState(""),
    [pointId, setPointId] = useState(""),
    [sceneId, setSceneId] = useState("");
  const training = useTraining(ready && !authExpired, trainingStep);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showHandoff, setShowHandoff] = useState(false);
  const [newProjectDraft, setNewProjectDraft] = useState<Project | null>(null),
    [showProjectDetails, setShowProjectDetails] = useState(false),
    [createError, setCreateError] = useState("");
  const creating = useRef(false);
  const [consent, setConsent] = useState(false),
    [pendingSubmit, setPendingSubmit] = useState(false);
  const [saved, setSaved] = useState("");
  const current = useRef<Project | null>(null),
    saving = useRef<Promise<Project> | null>(null),
    lastSaved = useRef("");
  current.current = project;
  const report = (e: unknown) => {
    setError(
      e instanceof Error ? e.message : "Nie udało się wykonać operacji.",
    );
    if (e instanceof ApiError && [401, 419, 428].includes(e.status)) {
      setPaused(true);
      setAuthExpired(true);
    }
    if (e instanceof ApiError && e.status === 409) setPaused(true);
  };
  const [visibleLayers, setVisibleLayers] = useState<Layer[]>(()=>[...layers]);
  const adopt = (p: Project) => {
    setVisibleLayers([...layers]);
    p = normalizeProject(p);
    setActivity({});
    setCheckFloor(undefined);
    current.current = p;
    setProject(p);
    lastSaved.current = businessData(p);
    setSaved(lastSaved.current);
    setRoomId(p.rooms[0]?.id ?? "");
    setPointId(p.points[0]?.id ?? "");
    setSceneId("");
    setError("");
    setPaused(false);
    setConsent(false);
    setPendingSubmit(false);
    setShowHandoff(false);
  };
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [listError, setListError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const listSequence = useRef(0);
  const refreshProjects = async (term = '', next = 1) => {
    const sequence = ++listSequence.current;
    setListError('');
    setLoadingList(true);
    try {
      const suffix = term || next > 1 ? '&page=' + next + '&q=' + encodeURIComponent(term) : '';
      const r = await request<{ projects: ProjectRow[]; hasMore?: boolean }>('projects&summary=1' + suffix);
      if (sequence !== listSequence.current) return;
      setFilter(term);
      setPage(next);
      setHasMore(!!r.hasMore);
      setProjects(r.projects);
      setShowProjects(true);
    } catch (e) {
      if (sequence !== listSequence.current) return;
      if (!showProjects || (e instanceof ApiError && [401,419,428].includes(e.status))) {
        setShowProjects(false);
        throw e;
      }
      setListError('Nie udało się odświeżyć listy. Spróbuj ponownie.');
    } finally {
      if (sequence === listSequence.current) setLoadingList(false);
    }
  };
  useEffect(() => {
    let mounted = true;
    session().then(async info => {
      if (!mounted) return;
      setIsAdmin(info.user?.role === 'admin');
      if (reviewId) return;
      setTrainingStep(info.trainingStep);
      const params = new URLSearchParams(location.search);
      const last = params.has('new') ? null : params.get('project') || sessionStorage.getItem('knx-last-project');
      if (last) {
        try {
          const r = await loadProject(last);
          if (mounted) adopt(r.project);
          return;
        } catch (e) {
          if (!(e instanceof ApiError && [404, 422].includes(e.status))) throw e;
          sessionStorage.removeItem('knx-last-project');
          if (params.has('project')) setNotice('Projekt jest niedostępny. Sprawdź dostęp lub wybierz projekt z listy.');
        }
      }
      if (mounted) await refreshProjects();
    }).catch(e => {
      if (mounted) report(e);
    }).finally(() => { if (mounted) setReady(true); });
    return () => {
      mounted = false;
    };
  }, []);
  const projectData = React.useMemo(() => project && businessData(project), [project]);
  const dirty = !!project && !access?.closed && projectData !== saved;
  useEffect(() => {
    setActivity(previous => Object.keys(previous).length ? {} : previous);
  }, [projectData]);
  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  async function persist(): Promise<Project> {
    if (saving.current) await saving.current;
    const snapshot = current.current!;
    if (lastSaved.current === businessData(snapshot) && snapshot.revision > 0)
      return snapshot;
    setBusy(true);
    const task = (async () => {
      const r = await saveProject(snapshot);
      lastSaved.current = businessData(snapshot);
      setSaved(lastSaved.current);
      const latest = current.current!;
      const merged =
        latest.id === snapshot.id
          ? {
              ...latest,
              revision: r.project.revision,
              updatedAt: r.project.updatedAt,
              attachments: r.project.attachments,
              submissions: r.project.submissions,
            }
          : latest;
      current.current = merged;
      setProject(merged);
      sessionStorage.setItem("knx-last-project", merged.id);
      setError("");
      setPaused(false);
      return r.project;
    })();
    saving.current = task;
    try {
      return await task;
    } catch (e) {
      setPaused(true);
      throw e;
    } finally {
      saving.current = null;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!dirty || !ready || busy || paused) return;
    const timer = setTimeout(() => {
      persist().catch(report);
    }, 1800);
    return () => clearTimeout(timer);
  }, [project, ready, busy, paused, dirty]);
  const edit = (fn: (p: Project) => void) =>
    setProject((p) => {
      if (!p) return p;
      const copy = structuredClone(p);
      fn(copy);
      reconcileDali(copy);
      reconcile(p,copy);
      updateRoomChecks(p,copy);
      updateSceneTrials(p,copy);
      current.current = copy;
      return copy;
    });
  const logoControl = project && <StudioLogo key={project.id} logo={project.studioLogo} busy={busy} change={async file => {
    if (busy) return;
    if (!file) {
      edit(p => { delete p.studioLogo; });
      return;
    }
    setBusy(true);
    try {
      // The save endpoint accepts 1 MB including the rest of the project.
      const size = new Blob([JSON.stringify({ ...project, studioLogo: undefined })]).size;
      const logo = await prepareStudioLogo(file, 999900 - size);
      edit(p => { if (p.id === project.id) p.studioLogo = logo; });
    } finally { setBusy(false); }
  }}/>;
  async function choose(id: string) {
    if (dirty && !window.confirm("Pozostawić niezapisane zmiany?")) return;
    try {
      if (saving.current) await saving.current;
      const r = await loadProject(id);
      adopt(r.project);
      sessionStorage.setItem("knx-last-project", id);
      setShowProjects(false);
      setStep(0);
    } catch (e) {
      report(e);
    }
  }
  const startProject = async () => {
    if (busy) return;
    setCreateError('');
    setBusy(true);
    try {
      const defaults = (await session()).studioDefaults;
      const draft = { ...newProject(), name: '' };
      for (const field of defaults?.copy ?? []) draft[field] = defaults?.[field] ?? '';
      setNewProjectDraft(draft);
    } catch (e) {
      setShowProjects(false);
      report(e);
    } finally { setBusy(false); }
  };
  async function create(draft: Project) {
    if (creating.current) return;
    if (dirty && !window.confirm("Pozostawić niezapisane zmiany?")) return;
    creating.current = true;
    setBusy(true);
    setCreateError("");
    try {
      if (saving.current) await saving.current;
      setBusy(true);
      const r = await saveProject({ ...draft, name: draft.name.trim() });
      adopt(r.project);
      setNewProjectDraft(null);
      setShowProjects(false);
      setStep(0);
      sessionStorage.setItem("knx-last-project", r.project.id);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Nie udało się utworzyć projektu.");
      report(e);
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }
  async function upload(file: File) {
    if (file.size > 12 * 1024 * 1024) {
      setError("Plik musi mieć mniej niż 12 MB.");
      return;
    }
    try {
      await persist();
      setBusy(true);
      const form = new FormData();
      form.append("file", file);
      form.append("revision", String(current.current!.revision));
      const attachmentId = uid();
      const result = await request<{ project: Project }>(
        `upload&project=${current.current!.id}&id=${attachmentId}`,
        "POST",
        form,
      );
      const merged = {
        ...current.current!,
        attachments: result.project.attachments,
        revision: result.project.revision,
        updatedAt: result.project.updatedAt,
      };
      current.current = merged;
      setProject(merged);
      setNotice("Dodano dokument.");
      return result.project.attachments.find(a => a.id === attachmentId);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  async function exportCards(roomId?: string) {
    if (busy) return;
    try {
      const latest = await persist();
      setBusy(true);
      const rooms = roomId ? latest.rooms.filter(r => r.id === roomId) : latest.rooms;
      if (!rooms.length) throw Error('Dodaj pomieszczenie, aby pobrać kartę.');
      const { roomCards } = await import('./architecture-card');
      const blob = await roomCards(latest, rooms.map(r => r.id));
      const title = roomId ? rooms[0].name : 'Karty pomieszczeń';
      download(blob, title.replace(/[^\p{L}\d _-]/gu, '_') + '-r' + latest.revision + '.pdf');
      setExported(count => count + 1);
      markActivity('file');
      setNotice('Przygotowano PDF z kartami pomieszczeń.');
    } catch (e) {
      report(e);
    } finally { setBusy(false); }
  }
  async function exportDxf(id: string) {
    if (busy) return;
    try {
      const latest=await persist();
      const {scale,floor}=dxfSource(latest,id);
      if (!scale || !floor) throw Error('W Przestrzeni ustaw skalę rzutu wybranej kondygnacji.');
      setBusy(true);
      const {installationDxf}=await import('./architecture-dxf');
      const roomIds=latest.rooms.filter(r=>roomFloor(latest,r)?.id===floor.id).map(r=>r.id);
      const contents=installationDxf(latest,scale,roomIds,floor.id);
      const title=floor.name.replace(/[^\p{L}\d _-]/gu,'_');
      download(new Blob([contents],{type:'application/dxf'}),title+'-punkty-r'+latest.revision+'.dxf');
      setExported(count=>count+1);
      markActivity('file');
      setNotice('Przygotowano punkty kondygnacji w DXF.');
    } catch (e) { report(e); } finally { setBusy(false); }
  }
  async function exportFile(format: "pdf" | "xlsx" | "plans", visible?: import('./installation').Layer[]) {
    try {
      const p = await persist();
      setBusy(true);
      const exports = await import("./exports");
      const blob = format === 'plans' ? await (await import('./plan-export')).appendPlans(null,p,visible) :
        format === "pdf"
          ? await exports.buildPdf(p)
          : await exports.buildXlsx(p);
      download(blob, `${p.name.replace(/[^\p{L}\d_-]/gu, "_")}-KNX.${format==='plans'?'rzuty-'+visible?.join('-')+'.pdf':format}`);
      setExported(count => count + 1);
      markActivity('file');
      setNotice(`Przygotowano plik ${format==='plans'?'PDF':format.toUpperCase()}.`);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  async function removeFile(id: string) {
    if (
      !window.confirm(
        "Odpiąć dokument od projektu? Kopie w przekazanych briefach pozostaną dostępne.",
      )
    )
      return;
    try {
      const snapshot = await persist();
      setBusy(true);
      const result = await request<{ project: Project }>(
        "remove-file",
        "POST",
        {
          project: snapshot.id,
          id,
          revision: snapshot.revision,
        },
      );
      if (current.current?.id === result.project.id) {
        const merged = {
          ...current.current,
          attachments: result.project.attachments,
          revision: result.project.revision,
          updatedAt: result.project.updatedAt,
        };
        detachDocument(merged, id);
        reconcile(current.current, merged);
        current.current = merged;
        setProject(merged);
      }
      setNotice(
        "Dokument odpięty. Wcześniejsze briefy zachowują swoją dokumentację.",
      );
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!consent) {
      setError("Potwierdź przekazanie briefu.");
      return;
    }
    try {
      const snapshot = await persist();
      if (businessData(current.current!) !== businessData(snapshot)) {
        setError("Zapisz najnowsze zmiany przed przekazaniem.");
        return;
      }
      setBusy(true);
      const result = await request<{ project: Project }>("submit", "POST", {
        id: snapshot.id,
        revision: snapshot.revision,
        submissionId: uid(),
        consent: true,
      });
      const merged = {
        ...current.current!,
        revision: result.project.revision,
        updatedAt: result.project.updatedAt,
        submissions: result.project.submissions,
      };
      current.current = merged;
      setProject(merged);
      setConsent(false);
      setNotice(
        "Zachowano kopię briefu. Dostęp Delitech ustawisz osobno w ustawieniach projektu.",
      );
      setPendingSubmit(false);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  const pending = project && roomChecks(project).find(row => !row.complete);
  const returnToRooms = () => {
    if (!pending) return;
    setStep(0);
    setShowHandoff(false);
    setCheckFloor({id: pending.floor.id});
    setRoomId(pending.missing?.id ?? pending.rooms[0]?.id ?? '');
    setNotice('');
  };
  useEffect(() => {
    if (pending && step > 0) returnToRooms();
  }, [step,pending?.floor.id]);
  const openHandoff = () => {
    if (pending) return returnToRooms();
    setShowHandoff(true);
    markActivity('documentation');
  };
  const go = (n: number) => {
    if (n > 0 && pending) { returnToRooms(); return; }
    setStep(n);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  if (reviewId) return <div className="app"><main className="architect arch-guest">
    {ready ? <Reviews id={reviewId}/> : <p>Wczytywanie…</p>}
    <a className="outline" href="/editor?new=1">Wróć do moich projektów</a>
  </main></div>;
  if (access?.closed) return <div className="app"><main className="empty-start">
    <Icon name="ShieldCheck" size={40}/><h1>Dostęp do projektu wygasł</h1>
    <p>Nie można już przeglądać ani zapisywać tego projektu.</p>
    <a className="primary" href="/editor?new=1">Wróć do moich projektów</a>
  </main></div>;
  return (
    <div className="app">
      <header className={`topbar${project ? " has-project" : ""}`}>
        <Brand negative={appearance.theme === 'dark'} />
        <div className="app-name">
          <strong>Pracownia KNX</strong>
          <span>PRZESTRZEŃ DLA ARCHITEKTÓW</span>
        </div>
        {project && (
          <>
            <div className="project-identity">
              <h1 title={project.name}>{project.name}</h1>
              <span title={project.studio || "Pracownia do uzupełnienia"}>
                {access?.support ? 'Delitech · dostęp do edycji' : project.studio || "Pracownia do uzupełnienia"}
              </span>
              {step <= 2 && <PlanLayers value={visibleLayers} change={setVisibleLayers}/>}
              <Tool icon="Pencil" label="Ustawienia projektu" onClick={() => setShowProjectDetails(true)}/>
            </div>
            <div className="save-area">
              <button
                className={`save-state ${dirty ? "unsaved" : ""}`}
                onClick={() => persist().catch(report)}
                disabled={busy}
                aria-label={busy ? "Zapisywanie…" : dirty ? "Zapisz zmiany" : "Zapisano"}
              >
                <Icon
                  name={busy ? "LoaderCircle" : dirty ? "Save" : "CircleCheck"}
                  size={18}
                />
                <span>{busy ? "Zapisywanie…" : dirty ? "Zapisz zmiany" : "Zapisano"}</span>
              </button>
              <button className="version" disabled={busy || dirty || isDemo} title={dirty ? "Zapisz zmiany przed porównaniem" : "Historia projektu"}
                aria-label="Historia projektu" onClick={() => setHistoryOpen(true)}>
                <strong>Wersja {String(project.revision).padStart(2, "0")}</strong>
                <span>
                  {project.updatedAt
                    ? new Date(project.updatedAt).toLocaleDateString("pl-PL")
                    : ""}
                </span>
              </button>
            </div>
          </>
        )}
        <div className="top-actions">
          <PlannerAssistant project={project} step={step} roomId={roomId} pointId={pointId}
            training={training}
            navigate={to => helpNavigation.current?.(to)} busy={busy} ready={ready && !authExpired}/>
          <ThemeSwitch {...appearance}/>
          <button
            className="quiet"
            aria-label="Projekty zespołu"
            title="Projekty zespołu"
            onClick={() => {
              setQuery('');
              refreshProjects()
                .catch(report);
            }}
            disabled={!ready || busy}
          >
            <Icon name="FolderOpen" />
            <span>Projekty zespołu</span>
          </button>
          <a href={panelUrl} className="quiet panel-link" aria-label="Panel i konto" title="Panel i konto" onClick={e => { if (dirty && !confirm('Masz niezapisane zmiany. Przejść do panelu?')) e.preventDefault(); }}><Icon name="Settings2" /><span>Panel i konto</span></a>
          <Tool
            icon="LogOut"
            label="Wyloguj"
            onClick={() => {
              if (
                dirty &&
                !window.confirm("Masz niezapisane zmiany. Wylogować?")
              )
                return;
              request("logout", "POST")
                .then(() => location.reload())
                .catch(report);
            }}
          />
        </div>
        {project && step === steps.length - 1 && (
          <div className="workflow-navigation-actions">
            <button className="primary" aria-label="Przekaż do konsultacji" title="Przekaż do konsultacji"
              onClick={openHandoff} disabled={busy}>
              <Icon name="FolderOpen" />
              <span>Dokumentacja</span>
            </button>
          </div>
        )}
      </header>
      {(error || (paused && dirty)) && (
        <div className="alert" role="alert">
          <Icon name="TriangleAlert" />
          <span>{error} {paused && dirty && 'Autozapis wstrzymany.'}</span>
          {paused && dirty && !authExpired && <button disabled={busy} onClick={() => persist().catch(report)}>Ponów zapis</button>}
          {project && (
            <button onClick={() => downloadJson(project)}>
              Pobierz kopię JSON
            </button>
          )}
          {authExpired && (
            <a href={panelUrl} target="_blank" rel="noreferrer">
              Otwórz konto w nowej karcie
            </a>
          )}
          {authExpired && (
            <button
              onClick={() =>
                session()
                  .then(() => {
                    setAuthExpired(false);
                    setPaused(false);
                    setError("");
                  })
                  .catch(report)
              }
            >
              Odśwież sesję
            </button>
          )}
          {!paused && <Tool
            icon="X"
            label="Zamknij komunikat"
            onClick={() => setError("")}
          />}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          <Icon name="CircleCheck" />
          {notice}
          <Tool
            icon="X"
            label="Zamknij powiadomienie"
            onClick={() => setNotice("")}
          />
        </div>
      )}
      {!project ? (
        <main className="empty-start">
          <Icon name="PanelsTopLeft" size={42} />
          <h1>
            {ready ? "Twoja przestrzeń projektowa" : "Otwieranie Pracowni KNX…"}
          </h1>
          {ready && (
            <button className="primary" disabled={busy} onClick={startProject}>
              <Icon name="Plus" />
              Nowy projekt
            </button>
          )}
        </main>
      ) : (
        <>
          <div className="workflow-navigation">
          <h2 className="stage-heading" id="stage-heading">{steps[step]}</h2>
          <nav className="steps" aria-label="Etapy projektu">
            {steps.map((s, i) => {
              const StageIcon = stageIcons[i];
              return (
              <button
                key={s} data-guide-step={i+1} aria-label={`${i + 1}. ${s}`} title={s}
                aria-current={step === i ? "step" : undefined}
                className={`${step === i ? "active" : ""} ${step > i ? "previous" : ""}`}
                onClick={() => go(i)}
              >
                <StageIcon size={20} aria-hidden="true"/>
                <span className="step-number">0{i + 1}</span>
                <span className="stage-label">{s}</span>
              </button>
              );
            })}
          </nav>

          </div>
          <main aria-labelledby="stage-heading" className={`workspace step-${step} unified-workspace`}>
            <LayerContext.Provider value={visibleLayers}>
            <PlanAppearanceProvider key={project.id}>
              <WallPickerProvider>
                <ProjectFlow key={project.id} exportDxf={exportDxf} persist={isDemo ? undefined : persist}
                  exportCards={exportCards} logoControl={logoControl} markActivity={markActivity} checkFloor={checkFloor} helpNavigation={helpNavigation} project={project} step={step} roomId={roomId} setRoomId={setRoomId}
                  pointId={pointId} setPointId={setPointId} sceneId={sceneId} setSceneId={setSceneId}
                  edit={edit} upload={upload} busy={busy} go={go} openDetails={() => setShowProjectDetails(true)} openHandoff={openHandoff}/>
              </WallPickerProvider>
            </PlanAppearanceProvider>
            </LayerContext.Provider>
          </main>
        </>
      )}
      {training.start!==null && !authExpired && <Training project={project} activity={activity} step={step} roomId={roomId} pointId={pointId} save={training.save} exit={training.exit} exported={exported} start={training.start} restart={training.restart}/>}
      {historyOpen && project && <ProjectHistory project={project} close={() => setHistoryOpen(false)} download={downloadJson}
        restored={p => { adopt(p); setHistoryOpen(false); setStep(0); setNotice('Przywrócono projekt jako wersję ' + p.revision + '.'); }}/>}
      {showHandoff && project && <Modal title="Dokumentacja i przekazanie" onClose={() => setShowHandoff(false)}>
        {!!project.rooms.length && <RoomDocuments project={project} roomId={roomId} busy={busy} exportCards={exportCards} exportDxf={exportDxf}/>}
        <Handoff project={project} logoControl={logoControl} support={isAdmin && access?.support !== false} exportFile={exportFile} downloadJson={downloadJson} upload={upload} removeFile={removeFile}
          busy={busy} consent={consent} setConsent={setConsent} setPendingSubmit={setPendingSubmit}/>
      </Modal>}
      {newProjectDraft && <Modal title="Nowy projekt" onClose={() => { if (!creating.current) setNewProjectDraft(null); }}>
        <form className="project-setup" onSubmit={e => { e.preventDefault(); if (newProjectDraft.name.trim()) void create(newProjectDraft); }}>
          <p className="muted">Uzupełnij dane inwestycji. Później możesz je zmienić przy nazwie projektu.</p>
          <fieldset className="project-setup-fields" disabled={busy}>
            <ProjectDetails project={newProjectDraft} edit={fn => setNewProjectDraft(p => { if (!p) return p; const next = structuredClone(p); fn(next); return next; })}/>
          </fieldset>
          {createError && <p className="project-setup-error" role="alert">{createError}</p>}
          <div className="row end project-setup-actions">
            <button className="outline" type="button" disabled={busy} onClick={() => setNewProjectDraft(null)}>Anuluj</button>
            <button className="primary" type="submit" disabled={busy || !newProjectDraft.name.trim()}><Icon name={busy ? 'LoaderCircle' : 'Plus'}/>{busy ? 'Tworzenie projektu…' : 'Utwórz projekt'}</button>
          </div>
        </form>
      </Modal>}
      {showProjectDetails && project && <Modal title="Ustawienia projektu" onClose={() => setShowProjectDetails(false)}>
        <div className="project-setup">
          {!isDemo && <button type="button" className="outline" disabled={busy || dirty} onClick={() => { setShowProjectDetails(false); setHistoryOpen(true); }}>
            Historia projektu · wersja {project.revision}{dirty && ' · oczekuje na zapis'}</button>}
          <ProjectAccess key={project.id} id={project.id} name={project.name}/>
          <ProjectDetails project={project} edit={edit}/>
          <div className="row end project-setup-actions"><button className="primary" onClick={() => setShowProjectDetails(false)}>Gotowe</button></div>
        </div>
      </Modal>}
      {showProjects && ready && !newProjectDraft && (
        <Modal title="Projekty zespołu" onClose={() => { listSequence.current++; setLoadingList(false); setShowProjects(false); }}>
          <div className="row project-actions">
            <ThemeSwitch {...appearance}/>
            <button
              className="primary"
              onClick={startProject}
              disabled={busy}
            >
              <Icon name="Plus" />
              Nowy projekt
            </button>
            <button
              className="outline"
              onClick={() => create(exampleProject())}
              disabled={busy}
            >
              <Icon name="House" />
              Projekt przykładowy
            </button>
            {training.start===null && <button type="button" className="outline" onClick={()=>training.launch()}><GraduationCap size={20} aria-hidden/>Asystent{training.progress ? ' · Wznów' : ''}</button>}
            {!isDemo && <a className="outline" target="_blank" rel="noreferrer" href={panelUrl + '/profile#logo-pracowni'}
              title="Ustawienia konta · logo dla nowych projektów (nowa karta)"><Icon name="Image" size={18}/>Logo konta</a>}
          </div>
          <form className="row search-projects" onSubmit={e => { e.preventDefault(); refreshProjects(query.trim()).catch(report); }}>
            <input type="search" maxLength={180} value={query} aria-label="Szukaj projektu lub pracowni" placeholder="Nazwa projektu lub pracowni"
              onChange={e => setQuery(e.target.value)}/>
            <button type="submit" className="outline" disabled={loadingList}>Szukaj</button>
            {(query || filter) && <button className="quiet" type="button" onClick={() => { setQuery(''); refreshProjects().catch(report); }}>Wyczyść</button>}
          </form>
          {listError && <p className="field-warning" role="alert">{listError}</p>}
          <div className="project-list" aria-busy={loadingList}>
            {projects.map((p) => (
              <button key={p.id} disabled={loadingList || busy} onClick={() => choose(p.id)}>
                <Icon name="Folder" />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.studio || "Bez nazwy pracowni"} ·{" "}
                    {new Date(p.updatedAt).toLocaleDateString("pl-PL")}
                  </small>
                </span>
                {(p.submissionCount ?? p.submissions?.length ?? 0) > 0 && (
                  <span className="badge">Brief przekazany</span>
                )}
                <Icon name="ArrowRight" />
              </button>
            ))}
            {!projects.length && (
              <p className="empty-inline">{filter ? 'Brak pasujących projektów.' : 'Nie ma jeszcze projektów.'}</p>
            )}
          </div>
          {(page > 1 || hasMore) && <div className="row spread">
            <button className="outline" disabled={loadingList || page === 1} onClick={() => refreshProjects(filter,page-1).catch(report)}>Poprzednia</button>
            <span>Strona {page}</span>
            <button className="outline" disabled={loadingList || !hasMore} onClick={() => refreshProjects(filter,page+1).catch(report)}>Następna</button>
          </div>}
          <p className="small muted">
            Widzisz swoje projekty oraz projekty udostępnione Twojemu kontu.
            Współpracowników dodasz w panelu. Dostęp administratorom Delitech nadaje właściciel w ustawieniach danego projektu.
          </p>
        </Modal>
      )}
      {pendingSubmit && project && (
        <Modal
          title="Przekazać tę wersję briefu?"
          onClose={() => setPendingSubmit(false)}
        >
          <p>
            Zachowamy kopię projektu <strong>{project.name}</strong> wraz z
            listą {issues(project).length} otwartych ustaleń. Późniejsze zmiany
            nie zmienią przekazanej wersji. Ta czynność nie zmienia dostępu Delitech.
          </p>
          <div className="row end">
            <button className="outline" onClick={() => setPendingSubmit(false)}>
              Wróć do edycji
            </button>
            <button className="primary" onClick={submit} disabled={busy}>
              Potwierdź przekazanie
              <Icon name="Send" />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
