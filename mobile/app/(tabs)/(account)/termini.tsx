import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import tw from 'twrnc';
import Section from '../../../components/account/section';

const TermsAndConditionsPage = () => {
  return (
    <ScrollView style={tw`bg-black`}>
      <View style={tw`p-4`}>
        <Text style={tw`text-2xl font-bold mb-4 text-white`}>Termini e Condizioni</Text>

        <Section title="1. Accettazione dei termini">
          <Text style={tw`text-gray-300`}>Utilizzando questa applicazione, l'utente accetta i seguenti termini e condizioni.</Text>
        </Section>

        <Section title="2. Descrizione del servizio">
          <Text style={tw`text-gray-300`}>L'app mostra informazioni su film, serie TV e anime fornite da TheMovieDB (TMDB). Non trasmette contenuti protetti da diritto d'autore: gli unici video sono cortometraggi dimostrativi con licenza Creative Commons.</Text>
        </Section>

        <Section title="3. Licenza d'uso">
          <Text style={tw`text-gray-300`}>Concediamo una licenza limitata, non esclusiva e non trasferibile per utilizzare l'app per uso personale e non commerciale.</Text>
        </Section>

        <Section title="4. Restrizioni d'uso">
          <Text style={tw`text-gray-300`}>È vietato:</Text>
          <Text style={tw`text-gray-300`}>- Riprodurre, modificare o distribuire i contenuti</Text>
          <Text style={tw`text-gray-300`}>- Utilizzare l'app per scopi illegali</Text>
          <Text style={tw`text-gray-300`}>- Tentare di accedere non autorizzato ai nostri sistemi</Text>
        </Section>

        <Section title="5. Contenuti di terze parti">
          <Text style={tw`text-gray-300`}>Non siamo responsabili per l'accuratezza, legalità o qualità dei contenuti forniti da terzi.</Text>
        </Section>

        <Section title="6. Diritti di proprietà intellettuale">
          <Text style={tw`text-gray-300`}>I dati e le immagini dei titoli provengono da TMDB e appartengono ai rispettivi proprietari. Questo prodotto usa l'API di TMDB ma non è approvato né certificato da TMDB. I diritti sull'app stessa e sul suo codice sorgente appartengono a noi.</Text>
        </Section>

        <Section title="7. Limitazione di responsabilità">
          <Text style={tw`text-gray-300`}>L'app è fornita "così com'è". Non garantiamo la sua disponibilità continua o priva di errori.</Text>
        </Section>

        <Section title="8. Modifiche ai termini">
          <Text style={tw`text-gray-300`}>Ci riserviamo il diritto di modificare questi termini in qualsiasi momento.</Text>
        </Section>

      </View>
    </ScrollView>
  );
};


export default TermsAndConditionsPage;