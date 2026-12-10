import React from 'react';
import { ChatCircleText, Blueprint, SlidersHorizontal, Handshake } from '@phosphor-icons/react';
import { pageUrl } from '../site';
import './HomeWorkflow.css';

const steps = [
  {
    title: 'Zaczynamy od Ciebie',
    icon: ChatCircleText,
    description: 'Dobry system zaczyna się od rozmowy. Poznajemy Twój dom, przyzwyczajenia i to, co ma ułatwiać Ci codzienność.',
    details: ['Ustalamy potrzebne funkcje i priorytety', 'Rozmawiamy o budżecie i etapie inwestycji', 'Włączamy architekta do wspólnych ustaleń'],
    result: 'Jasny zakres i kierunek projektu',
  },
  {
    title: 'Przekładamy pomysł na plan',
    icon: Blueprint,
    description: 'Dobieramy urządzenia KNX i sposób obsługi. Z architektem i wykonawcami uzgadniamy, jak przygotować instalację.',
    details: ['Łączymy funkcjonalność z estetyką wnętrza', 'Uzgadniamy okablowanie, rozdzielnicę i podział prac', 'Planujemy miejsce na przyszłe potrzeby'],
    result: 'Dobór urządzeń i uzgodnienia instalacyjne',
  },
  {
    title: 'Nadajemy domowi Twój rytm',
    icon: SlidersHorizontal,
    description: 'Programujemy działanie urządzeń i łączymy je w sceny. Światło, osłony i temperatura zaczynają ze sobą współpracować.',
    details: ['Konfigurujemy przyciski i wybrane sposoby sterowania', 'Tworzymy sceny dopasowane do Twojego dnia', 'Sprawdzamy funkcje i dopracowujemy ustawienia'],
    result: 'Uruchomiony i przetestowany system',
  },
  {
    title: 'Oddajemy stery w Twoje ręce',
    icon: Handshake,
    description: 'Pokazujemy, jak korzystać z gotowej instalacji. Wspólnie przechodzimy przez jej funkcje, aby obsługa była po prostu naturalna.',
    details: ['Przeprowadzamy instruktaż dla domowników', 'Przekazujemy uzgodnioną dokumentację', 'Ustalamy dalsze wsparcie i możliwości rozbudowy'],
    result: 'Pewna obsługa i plan dalszej opieki',
  },
];

export function HomeWorkflow() {
  return (
    <section id="wspolpraca" className="home-workflow" aria-labelledby="home-workflow-title">
      <div className="home-editorial__wrap">
        <header className="home-workflow__header">
          <div>
            <p className="home-workflow__eyebrow">Współpraca z InteliSpaces</p>
            <h2 id="home-workflow-title">Dobry plan.<br /><span>Inteligentny dom.</span></h2>
          </div>
          <p className="home-workflow__intro">Od pierwszej rozmowy do codziennego komfortu. Prowadzimy Cię przez kolejne etapy, łącząc technologię z tym, jak chcesz mieszkać.</p>
        </header>

        <ol className="home-workflow__timeline" role="list">
          {steps.map(({ title, icon: Icon, description, details, result }, index) => (
            <li className="home-workflow__step" key={title}>
              <div className="home-workflow__step-top" aria-hidden="true">
                <span className="home-workflow__number">0{index + 1}</span>
                <span className="home-workflow__icon"><Icon size={28} weight="light" /></span>
              </div>
              <h3>{title}</h3>
              <p className="home-workflow__description">{description}</p>
              <ul className="home-workflow__details">
                {details.map(detail => <li key={detail}>{detail}</li>)}
              </ul>
              <p className="home-workflow__result"><span>Efekt</span>{result}</p>
            </li>
          ))}
        </ol>

        <div className="home-workflow__contact">
          <p>Masz pomysł na swój dom?<br /><strong>Zacznijmy od rozmowy.</strong></p>
          <a href={pageUrl('contact')} className="home-workflow__cta">Porozmawiajmy o Twoim domu</a>
        </div>
      </div>
    </section>
  );
}
