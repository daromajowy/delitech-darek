import { useState } from 'react';
import { LayerChoices } from './InstallationFields';
import { inAutomation, installations, layers, type Layer } from './installation';
import { isIntegration } from './home-devices';
import { accessPoints, cameras } from './access-points';
import { Brand, Check, Files, Icon } from './components';
import { issues, sensors, summary, type Project } from './model';
import { isDemo, panelUrl } from './api';
import { isJung, modules } from './sensor-layout';
import { panelArtwork } from './panel-artwork';

function SelectedSensors({project}: {project: Project}) {
  const selected = project.points.flatMap(point => {
    const parts = modules(point);
    return parts.length ? parts : [{sensor:point.sensor,keys:point.bindings.length}];
  });
  return <div className="paper-sensors">
    {sensors.map(s => {
      const entries = selected.filter(m => m.sensor === s.name);
      if (!entries.length) return null;
      if (!isJung(s.name)) return <figure key={s.name}>
        {s.image && <img src={`media/${s.image}`} alt={s.name}/>}
        <figcaption>{s.name}<small>{entries.length} pkt</small></figcaption>
      </figure>;
      return [...new Set(entries.map(m => m.keys))].map(keys => {
        const src = panelArtwork({sensor:s.name,finish:'Biały',bindings:Array(keys)});
        return <figure key={s.name + keys}>
          {src && <img src={src} alt={s.name}/>}
          <figcaption>{s.name} · {keys}<small>{entries.filter(m => m.keys === keys).length} szt.</small></figcaption>
        </figure>;
      });
    })}
  </div>;
}

export function Handoff({project,logoControl,support,exportFile,downloadJson,upload,removeFile,busy,consent,setConsent,setPendingSubmit}: {
 logoControl: React.ReactNode;
 project:Project; support:boolean; exportFile:(format:'pdf'|'xlsx'|'plans',visible?:Layer[])=>void; downloadJson:(p:Project)=>void; upload:(f:File)=>void; removeFile:(id:string)=>void; busy:boolean; consent:boolean; setConsent:(v:boolean)=>void; setPendingSubmit:(v:boolean)=>void;
}) {
  const [visible,setVisible]=useState<Layer[]>([...layers]);
  const outside=installations(project).filter(({c})=>!inAutomation(c)).length;
  return (<div className="brief-layout">
                <section className="brief-preview">
                  <div className="row spread">
                    <h3>Podsumowanie projektu</h3>
                    <button
                      className="quiet"
                      data-guide="export-pdf" onClick={() => exportFile("pdf")}
                      disabled={busy}
                    >
                      <Icon name="Download" />
                      Pobierz PDF
                    </button>
                  </div>
                  <div className="brief-branding">
                    {logoControl}
                    <small className="muted">Zmiany tylko w tym projekcie · PNG, JPG lub WebP do 5 MB
                      {!isDemo && <><br/><a href={panelUrl + '/profile#logo-pracowni'} target="_blank" rel="noreferrer"
                        style={{color:'var(--accent)', textDecoration:'underline'}}>Ustaw logo dla nowych projektów</a></>}
                    </small>
                  </div>
                  <article className="paper">
                    <div className={project.studioLogo ? "paper-branding" : "row spread"}>
                      <Brand />
                      {project.studioLogo && <img className="paper-studio-logo" src={project.studioLogo} alt="Logo pracowni"/>}
                      <span className="small muted">
                        BRIEF KNX · {String(project.revision).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="paper-title">
                      <span className="eyebrow">
                        ZAŁOŻENIA AUTOMATYKI BUDYNKU
                      </span>
                      <h2>{project.name}</h2>
                      <p>
                        {project.studio} ·{" "}
                        {project.city || "Lokalizacja do ustalenia"}
                      </p>
                    </div>
                    <div className="paper-stats">
                      {Object.entries({
                        Pomieszczenia: summary(project).rooms,
                        Obwody: summary(project).circuits,
                        ...(outside ? {'Poza KNX':outside} : {}),
                        ...(project.homeDevices?.some(d => !isIntegration(d)) ? { 'Urządzenia domu': project.homeDevices.filter(d => !isIntegration(d)).length } : {}),
                        ...(project.homeDevices?.some(isIntegration) ? { 'Integracje projektu': project.homeDevices.filter(isIntegration).length } : {}),
                        ...(cameras(project).length ? { Kamery: cameras(project).length } : {}),
                        ...(accessPoints(project).length ? { 'Punkty dostępowe': accessPoints(project).length } : {}),
                        Sterowanie: summary(project).points,
                        Sceny: summary(project).scenes,
                      }).map(([label, n]) => (
                        <div key={label}>
                          <strong>{n}</strong>
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                    <h3>Zakres pomieszczeń</h3>
                    <table>
                      <thead>
                        <tr>
                          <th>Pomieszczenie</th>
                          <th>Obwody</th>
                          <th>Punkty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {project.rooms.map((r) => (
                          <tr key={r.id}>
                            <td>
                              {r.name}
                              <small>
                                {r.floor} · {r.area ?? "—"} m²
                              </small>
                            </td>
                            <td>{r.circuits.filter(inAutomation).length}</td>
                            <td>
                              {
                                project.points.filter(
                                  (pt) => pt.roomId === r.id,
                                ).length
                              }
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <h3>Wybrane sensory</h3>
                    <SelectedSensors project={project}/>
                    <h3>Sceny</h3>
                    <div className="scene-chips">
                      {project.scenes.map((s) => (
                        <span key={s.id}>
                          <Icon name={s.icon} size={17} />
                          {s.name}
                        </span>
                      ))}
                    </div>
                    <div className="paper-note">
                      Brief funkcjonalny do konsultacji i wyceny. Nie zastępuje
                      projektu wykonawczego ani doboru zabezpieczeń. Wykończenia i zgodność urządzeń wymagają
                      potwierdzenia.
                    </div>
                  </article>
                </section>
                <aside className="right-panel brief-aside">
                  <h2>Gotowe do rozmowy</h2>
                  <details className="flow-details export-layers">
                    <summary><Icon name="Layers" size={16}/>Rzuty dla wykonawcy<Icon name="ChevronDown" size={15}/></summary>
                    <p className="small muted">Osobny PDF bez briefu. Filtr dotyczy dodanych znaczników. Oryginalny podkład pozostaje widoczny.</p>
                    <LayerChoices value={visible} change={setVisible}/>
                    <button className="outline" type="button" disabled={busy || !visible.length} onClick={()=>exportFile('plans',visible)}>
                      <Icon name="Download" size={15}/>Pobierz rzuty PDF
                    </button>
                  </details>
                  <div className="document-actions">
                    <button onClick={() => exportFile("pdf")} disabled={busy}>
                      <Icon name="FileText" />
                      <span>
                        Brief projektu
                        <small>PDF · sensory, sceny, uzgodnienia</small>
                      </span>
                      <Icon name="Download" />
                    </button>
                    <button onClick={() => exportFile("xlsx")} disabled={busy}>
                      <Icon name="Sheet" />
                      <span>
                        Zestawienie funkcji
                        <small>XLSX · pomieszczenia i obwody</small>
                      </span>
                      <Icon name="Download" />
                    </button>
                    <button disabled={busy} onClick={() => downloadJson(project)}>
                      <Icon name="FileJson" />
                      <span>
                        Kopia danych<small>JSON · pełny zapis projektu</small>
                      </span>
                      <Icon name="Download" />
                    </button>
                  </div>
                  <Files
                    project={project}
                    upload={upload}
                    remove={removeFile}
                    busy={busy}
                  />
                  <details className="pending-box" open>
                    <summary>
                      <strong>Do ustalenia ({issues(project).length})</strong>
                      <Icon name="ChevronDown" size={16} />
                    </summary>
                    <div className="issue-list">
                      {issues(project).map((issue, i) => (
                        <p key={i}>
                          <i />
                          {issue}
                        </p>
                      ))}
                      {!issues(project).length && (
                        <p>
                          <Icon name="Check" />
                          Założenia uzupełnione.
                        </p>
                      )}
                    </div>
                  </details>
                  {support ? <p className="small muted">Dostęp do edycji nie obejmuje przekazania briefu za projektanta.</p> : <>
                  <h3>Przekazanie do zespołu</h3>{isDemo && <p className="inline-info">Podgląd GitHub: eksport działa, przekazanie wymaga konta w aplikacji produkcyjnej.</p>}
                  <p className="small muted">
                    Przekaż aktualną wersję do konsultacji, także z otwartymi ustaleniami. To nie
                    jest zamówienie ani wysyłka e-mail. Administratorom Delitech dostęp nadaje właściciel w ustawieniach projektu.
                  </p>
                  <Check
                    label="Potwierdzam przekazanie danych projektu do przygotowania konsultacji i wyceny."
                    checked={consent}
                    onChange={setConsent}
                  />
                  <button
                    className="primary full"
                    disabled={busy || !consent || isDemo}
                    onClick={() => setPendingSubmit(true)}
                  >
                    <Icon name="Send" />
                    Przekaż brief
                  </button></>}
                  {project.submissions.length > 0 && (
                    <section className="receipt">
                      <Icon name="CircleCheck" />
                      <div>
                        <strong>
                          Przekazano {project.submissions.length} wersji
                        </strong>
                        <small>
                          Ostatnia:{" "}
                          {new Date(
                            project.submissions.at(-1)!.createdAt,
                          ).toLocaleString("pl-PL")}{" "}
                          · wersja {project.submissions.at(-1)!.revision}
                        </small>
                      </div>
                    </section>
                  )}
                </aside>
              </div>); }
