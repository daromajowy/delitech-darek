import React from 'react';
import { Blueprint, ChatCircleText, Handshake, SlidersHorizontal } from '@phosphor-icons/react';
import { pageUrl } from '../site';
import './HomeWorkflow.css';

const steps = [
  {
    title: 'Poznajemy Twój dom',
    icon: ChatCircleText,
    details: [
      'Rozmawiamy o tym, jak korzystasz z pomieszczeń.',
      'Wybieramy funkcje, które przydadzą Ci się na co dzień.',
      'Z Tobą i architektem ustalamy zakres i budżet.',
    ],
  },
  {
    title: 'Planujemy instalację',
    icon: Blueprint,
    details: [
      'Na rzucie zaznaczamy przyciski, czujniki i punkty oświetlenia.',
      'Dobieramy osprzęt KNX do wnętrza.',
      'Z elektrykiem uzgadniamy przewody i miejsce w rozdzielnicy.',
    ],
  },
  {
    title: 'Uruchamiamy sceny',
    icon: SlidersHorizontal,
    details: [
      'Przypisujemy funkcje do przycisków i pól na panelach.',
      'Łączymy światło, osłony i temperaturę w wybrane sceny.',
      'Na miejscu sprawdzamy, jak działają, i dopracowujemy ustawienia.',
    ],
  },
  {
    title: 'Przekazujemy Ci sterowanie',
    icon: Handshake,
    details: [
      'Pokazujemy domownikom obsługę na ich własnych urządzeniach.',
      'Przekazujemy uzgodnioną dokumentację.',
      'Omawiamy dalsze wsparcie i możliwości rozbudowy.',
    ],
  },
];

export function HomeWorkflow() {
  return (
    <section id="wspolpraca" className="home-workflow" aria-labelledby="home-workflow-title">
      <div className="home-editorial__wrap">
        <header className="home-workflow__header">
          <h2 id="home-workflow-title">Jak wygląda współpraca?</h2>
          <p>Od pierwszej rozmowy o Twoim domu do chwili, gdy jednym przyciskiem uruchamiasz ulubioną scenę.</p>
        </header>
        <ol className="home-workflow__timeline" role="list">
          {steps.map(({ title, icon: Icon, details }, index) => (
            <li className="home-workflow__step" key={title}>
              <div className="home-workflow__content">
                <div className="home-workflow__marker" aria-hidden="true">
                  <span className="home-workflow__number">0{index + 1}</span>
                  <span className="home-workflow__icon"><Icon size={25} weight="regular" /></span>
                </div>
                <h3>{title}</h3>
                <ul className="home-workflow__details">
                  {details.map(detail => <li key={detail}>{detail}</li>)}
                </ul>
              </div>
            </li>
          ))}
        </ol>
        <div className="home-workflow__contact">
          <a href={pageUrl('contact')} className="home-workflow__cta">Porozmawiajmy o Twoim domu</a>
        </div>
      </div>
    </section>
  );
}
