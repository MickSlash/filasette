import React, { useEffect } from 'react';
import Toast from 'react-native-toast-message';

interface ToastProps {
  type: string;
  title: string;
  message: string;
  position?: "top" | "bottom";
}

const ToastComponent: React.FC<ToastProps> = ({ type, title, message, position }) => {
  useEffect(() => {
    // Novità: Nascondiamo esplicitamente qualsiasi toast già visibile.
    // Questo è il passaggio chiave per evitare la sovrapposizione quando
    // il toast "isPending" viene sostituito da "isSuccess".
    Toast.hide();

    // Novità (Opzionale ma consigliato): Aggiungiamo un piccolo ritardo.
    // Diamo alla UI il tempo di processare il comando 'hide' prima di eseguire 'show'.
    // 50-100 millisecondi sono solitamente sufficienti e impercettibili per l'utente.
    const timer = setTimeout(() => {
      Toast.show({
        type,
        text1: title,
        text2: message,
        position: position || "top", // Assicurati di avere un valore di default
        autoHide: true,
        visibilityTime: 3000,
      });
    }, 100);

    // Funzione di pulizia di useEffect: viene eseguita quando il componente viene smontato.
    return () => {
      clearTimeout(timer);
    };

  }, [type, title, message, position]); // Le dipendenze rimangono le stesse

  return null; // Il componente continua a non renderizzare nulla di visibile
};

export default ToastComponent;