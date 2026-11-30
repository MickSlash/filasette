import { View, Text, ScrollView } from 'react-native';
import tw from 'twrnc';
import Section from '../../../components/account/section';

const LegalDisclaimerPage = () => {
  return (
    <ScrollView style={tw`bg-black`}>
      <View style={tw`p-4`}>
        <Text style={tw`text-2xl font-bold mb-4 text-white`}>Informazioni Legali e Disclaimer</Text>

        <Section title="Marchi e Proprietà Intellettuale">
          <Text style={tw`text-gray-300`}>Tutti i marchi e i nomi di prodotti o di aziende citati in questa app sono utilizzati a scopo di identificazione e appartengono ai rispettivi proprietari.</Text>
        </Section>

        <Section title="Natura delle Informazioni">
          <Text style={tw`text-gray-300`}>Qualunque informazione fornita su questa app è presentata unicamente a titolo indicativo e generale. Queste informazioni non devono essere considerate complete o esaustive.</Text>
        </Section>

        <Section title="Declino di Responsabilità">
          <Text style={tw`text-gray-300`}>Il curatore dell'app non si ritiene responsabile di eventuali problemi causati dal materiale presente nell'app e delle conseguenze che possono causare.</Text>
          <Text style={tw`text-gray-300 mt-2`}>Il curatore dell'app non si assume alcuna responsabilità riguardo eventuali danni o perdite di qualunque genere derivate dall'uso delle informazioni contenute nell'app stessa.</Text>
          <Text style={tw`text-gray-300 mt-2`}>Non viene prestata alcuna garanzia in relazione ai contenuti dell'app, né i materiali in essa contenuti, né le informazioni contenute nelle pagine all'interno dell'app.</Text>
        </Section>

        <Section title="Utilizzo dei Contenuti">
          <Text style={tw`text-gray-300`}>L'uso dei dati e delle indicazioni forniti nell'app da parte degli utenti è fatto in piena autonomia decisionale e con assunzione di propria esclusiva responsabilità.</Text>
        </Section>

        <Section title="Natura dell'App">
          <Text style={tw`text-gray-300`}>Questa app non è un prodotto editoriale e viene aggiornata senza alcuna periodicità. Non può pertanto considerarsi un prodotto editoriale ai sensi della legge 62/2001.</Text>
        </Section>

        <Section title="Diritti d'Autore">
          <Text style={tw`text-gray-300`}>Dati e immagini di film, serie TV e anime provengono da TheMovieDB (TMDB) e appartengono ai rispettivi proprietari. Questo prodotto usa l'API di TMDB ma non è approvato né certificato da TMDB.</Text>
        </Section>

        <Section title="Accettazione del Disclaimer">
          <Text style={tw`text-gray-300`}>L'utilizzazione delle informazioni e dei servizi offerti dall'app implicitamente comporta l'accettazione del presente declino di responsabilità.</Text>
        </Section>

        <Section title="Video dimostrativi">
          <Text style={tw`text-gray-300`}>Questa app è un progetto dimostrativo e non offre contenuti protetti da diritto d'autore. Gli unici video riproducibili sono cortometraggi della Blender Foundation (Big Buck Bunny, Tears of Steel) distribuiti con licenza Creative Commons Attribuzione (CC BY).</Text>
        </Section>
      </View>
    </ScrollView>
  );
};


export default LegalDisclaimerPage;
