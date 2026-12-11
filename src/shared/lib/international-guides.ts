import type { InternationalCategory } from './international-categories.ts'
import { universityLinks } from './university-links.ts'

type GuideText = {
  source: string
  summary: string
  steps: readonly string[]
  question: string
}

type Guide = {
  url: string
  verifiedOn: string
  ru: GuideText
  en: GuideText
}

const checked = '2026-12-11'
const students = {
  url: universityLinks.internationalStudents,
  verifiedOn: checked,
}
const studentSource = {
  ru: 'Информация для иностранных студентов · Московский Политех',
  en: 'Information for international students · Moscow Polytech',
}

export const internationalGuides = {
  registration: {
    ...students,
    ru: {
      source: studentSource.ru,
      summary:
        'Вопросы постановки на миграционный учёт и продления ведёт отдел консульско-визового обеспечения и миграционного учёта.',
      steps: [
        'Подготовь паспорт и миграционную карту. Если въезд был по визе, проверь действующую визу.',
        'Если продлеваешь учёт или меняешь место проживания, проверь, есть ли у тебя подтверждение текущего учёта.',
        'Сверь перечень для своей формы обучения и места проживания с отделом.',
      ],
      question:
        'Что подготовить для миграционного учёта иностранному студенту Московского Политеха?',
    },
    en: {
      source: studentSource.en,
      summary:
        'The university’s consular, visa and migration registration office handles registration and renewals.',
      steps: [
        'Prepare your passport and migration card. If you entered on a visa, check that visa.',
        'For a renewal or change of address, check whether you have proof of your current registration.',
        'Confirm the checklist for your study arrangement and accommodation with the office.',
      ],
      question:
        'What should a Moscow Polytech international student prepare for migration registration?',
    },
  },
  medical: {
    ...students,
    ru: {
      source: studentSource.ru,
      summary:
        'Университет публикует перечень организаций, где можно пройти миграционное медицинское освидетельствование.',
      steps: [
        'Уточни, идёт ли речь о миграционном освидетельствовании или справках для общежития, и проверь нужный перечень.',
        'Для миграционного освидетельствования выбери организацию из перечня, на который ссылается университет.',
        'Уточни в выбранной организации, что взять с собой, а в университете — как представить заключения.',
      ],
      question:
        'Где иностранному студенту пройти медицинское освидетельствование и какие справки уточнить?',
    },
    en: {
      source: studentSource.en,
      summary:
        'The university links to the list of providers authorised to carry out migration-related medical examinations.',
      steps: [
        'Check whether you need a migration medical examination or dormitory medical certificates, then use the relevant checklist.',
        'For a migration medical examination, choose a provider from the list linked by the university.',
        'Ask the provider what to bring and the university how to submit the medical documents.',
      ],
      question:
        'Where can an international student get a medical examination and check the required certificates?',
    },
  },
  insurance: {
    url: universityLinks.medicalCenter,
    verifiedOn: checked,
    ru: {
      source: 'Медицинский центр · Московский Политех',
      summary:
        'Медицинский центр направляет иностранных студентов за амбулаторной помощью в учреждения, указанные в полисе ДМС.',
      steps: [
        'Найди в полисе срок действия и список медицинских учреждений.',
        'Перед обращением проверь у страховщика, куда обращаться по твоему полису.',
        'Если полиса нет или срок заканчивается, уточни порядок оформления или продления у страховщика и в университете.',
      ],
      question:
        'Что иностранному студенту проверить в медицинском страховом полисе ДМС?',
    },
    en: {
      source: 'Medical centre · Moscow Polytech',
      summary:
        'For outpatient care, the university medical centre directs international students to the providers listed in their voluntary health insurance policy.',
      steps: [
        'Check your policy’s expiry date and the list of healthcare providers.',
        'Confirm with your insurer which provider you can use before seeking care.',
        'If you do not have a policy or it is expiring, check the application or renewal process with your insurer and the university.',
      ],
      question:
        'What should an international student check in their health insurance policy?',
    },
  },
  documents: {
    ...students,
    ru: {
      source: studentSource.ru,
      summary:
        'На странице для иностранных студентов есть отдельные инструкции по продлению учебной визы и её переносу в новый паспорт.',
      steps: [
        'Для вопроса о продлении проверь паспорт, действующую учебную визу и документы миграционного учёта.',
        'Сверь с отделом весь перечень для своей ситуации, в том числе нужны ли подтверждения, связанные с формой оплаты обучения.',
        'Если паспорт заменён, уточни порядок переноса визы отдельно.',
      ],
      question:
        'Что проверить перед консультацией о продлении учебной визы Московского Политеха?',
    },
    en: {
      source: studentSource.en,
      summary:
        'The international student page gives separate instructions for extending a student visa and transferring it to a new passport.',
      steps: [
        'For an extension, check your passport, current student visa and migration registration documents.',
        'Confirm the complete checklist for your situation with the office, including any proof related to tuition payment.',
        'If you have replaced your passport, ask about the visa transfer procedure separately.',
      ],
      question:
        'What should I check before asking Moscow Polytech about extending my student visa?',
    },
  },
  housing: {
    url: universityLinks.housingApplication,
    verifiedOn: checked,
    ru: {
      source: 'Оформление документов в общежитие · Московский Политех',
      summary:
        'На странице общежитий описаны формы заявлений и проверка документов для заселения.',
      steps: [
        'Найди форму для своей ситуации в цифровых сервисах личного кабинета обучающегося.',
        'Сверь перечень документов и медицинских справок на странице общежитий.',
        'Проверяй сообщения о рассмотрении заявления в личном кабинете.',
      ],
      question:
        'Где иностранному студенту проверить документы для общежития Московского Политеха?',
    },
    en: {
      source: 'Dormitory paperwork · Moscow Polytech',
      summary:
        'The university housing page explains the application forms and document checks for moving into a dormitory.',
      steps: [
        'Find the form for your situation in the student portal’s digital services.',
        'Check the list of documents and medical certificates on the housing page.',
        'Check the student portal for updates on your application.',
      ],
      question:
        'Where can an international student check the Moscow Polytech dormitory paperwork?',
    },
  },
  adaptation: {
    url: universityLinks.admittedStudents,
    verifiedOn: checked,
    ru: {
      source: 'Информация для зачисленных · Московский Политех',
      summary:
        'Университет публикует порядок знакомства с учебной группой и академическим тьютором для каждой формы обучения.',
      steps: [
        'Открой раздел для своей формы и уровня обучения.',
        'Проверь номер группы в личном кабинете и найди расписание в разделе для обучающихся.',
        'Уточни на организационной встрече или адаптивном курсе, кто твой академический тьютор.',
      ],
      question:
        'С чего начать учёбу и адаптацию иностранному студенту Московского Политеха?',
    },
    en: {
      source: 'Information for admitted students · Moscow Polytech',
      summary:
        'The university explains how to find your study group and academic tutor for each mode of study.',
      steps: [
        'Open the section for your level and mode of study.',
        'Check your group in the student portal and find your timetable in the student section.',
        'Ask at the orientation meeting or induction course who your academic tutor is.',
      ],
      question:
        'How can an international student get started with studies and orientation at Moscow Polytech?',
    },
  },
  contacts: {
    ...students,
    ru: {
      source: studentSource.ru,
      summary:
        'В официальном разделе есть отдельные контакты для миграционных и визовых вопросов и для поддержки иностранных студентов.',
      steps: [
        'По визе и миграционному учёту выбери отдел консульско-визового обеспечения и миграционного учёта.',
        'По вопросам адаптации выбери управление, которое работает с иностранными студентами.',
        'Открой контактную информацию в источнике и используй указанный там канал.',
      ],
      question:
        'К кому обратиться иностранному студенту Московского Политеха за помощью?',
    },
    en: {
      source: studentSource.en,
      summary:
        'The official page lists separate contacts for visa and migration matters and for general support for international students.',
      steps: [
        'For visa or migration registration matters, select the consular, visa and migration registration office.',
        'For orientation and support, select the team that works with international students.',
        'Open the contact information in the source and use the channel shown there.',
      ],
      question:
        'Who can an international student contact at Moscow Polytech for help?',
    },
  },
} satisfies Record<InternationalCategory, Guide>
