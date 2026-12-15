# Laboratório de Empresa Virtual 3D com Inteligência Artificial

## 1. Visão do projeto

O objetivo deste projeto é construir uma representação virtual e interativa de uma empresa de tecnologia em um ambiente 3D.

Inicialmente, o sistema deverá funcionar como um laboratório de simulação empresarial, representando funcionários, departamentos, reuniões, contratações, atividades, hierarquias e rotinas de trabalho.

Futuramente, essa empresa virtual deverá se transformar em uma plataforma real de desenvolvimento de software, utilizando uma arquitetura multiagente de inteligência artificial.

Cada funcionário virtual poderá representar um agente de IA com responsabilidades, competências, ferramentas, permissões e conhecimento específicos.

O usuário assumirá o papel de diretor da empresa, podendo acompanhar, gerenciar e interagir com toda a operação.

O projeto também deverá permitir, futuramente, a integração com o Eartrack, utilizando informações de reuniões reais para alimentar o conhecimento corporativo e os fluxos de desenvolvimento.

---

## 2. Objetivos do projeto

### Objetivos iniciais

- Construir uma empresa virtual visualmente agradável.
- Criar um ambiente 3D interativo.
- Simular o funcionamento de uma empresa de tecnologia.
- Criar funcionários com características individuais.
- Simular comportamentos e rotinas empresariais.
- Implementar departamentos e hierarquias.
- Simular processos de contratação.
- Simular reuniões e atividades.
- Construir uma arquitetura modular e extensível.
- Validar a experiência visual antes de integrar inteligência artificial.

### Objetivos futuros

- Transformar funcionários virtuais em agentes reais de IA.
- Desenvolver projetos de software utilizando múltiplos agentes.
- Gerenciar múltiplos projetos simultaneamente.
- Integrar repositórios de código.
- Implementar memória corporativa.
- Implementar uma arquitetura RAG.
- Integrar o Eartrack.
- Permitir comunicação direta com funcionários e gerentes.
- Acompanhar produtividade, custos e qualidade.
- Automatizar processos de desenvolvimento com supervisão humana.

---

## 3. Premissas fundamentais

O projeto deverá ser desenvolvido incrementalmente.

A primeira versão não deverá utilizar:

- LLMs.
- APIs de inteligência artificial.
- Bancos de dados vetoriais.
- Agentes reais.
- Integrações com repositórios.
- Integração com Eartrack.
- Infraestrutura distribuída complexa.

Inicialmente, todos os comportamentos deverão ser simulados.

A integração com inteligência artificial somente deverá acontecer após a aprovação da experiência visual e dos fluxos empresariais.

A arquitetura deverá estar preparada para essa evolução, sem implementar antecipadamente funcionalidades desnecessárias.

---

## 4. Experiência visual

O ambiente deverá representar uma empresa de tecnologia em formato de maquete 3D interativa.

A referência conceitual é um jogo de gerenciamento empresarial, combinado com uma plataforma de gerenciamento de projetos e agentes de inteligência artificial.

O ambiente deverá possuir identidade visual própria.

Evitar uma aparência genérica de dashboard administrativo.

O ambiente 3D deverá ser o elemento central da experiência.

### 4.1. Câmera

Implementar:

- Câmera isométrica ou perspectiva semelhante.
- Zoom.
- Rotação.
- Movimentação pelo ambiente.
- Seleção de funcionários.
- Seleção de salas.
- Possibilidade de acompanhar um funcionário.
- Possibilidade de visualizar departamentos individualmente.

### 4.2. Ambiente empresarial

A empresa poderá possuir inicialmente:

- Recepção.
- Área de desenvolvimento.
- Área de arquitetura de software.
- Área de produto.
- Área de design.
- Área de qualidade e testes.
- Sala de gerenciamento.
- Sala da diretoria.
- Sala de reuniões.
- Sala de entrevistas.
- Copa.
- Área de descanso.
- Área de lazer.
- Corredores.
- Estações de trabalho.

Não é necessário implementar todos os ambientes na primeira entrega.

A empresa deverá permitir expansão futura.

### 4.3. Objetos do ambiente

- Mesas.
- Cadeiras.
- Computadores.
- Monitores.
- Sofás.
- Televisores.
- Quadros.
- Plantas.
- Portas.
- Divisórias.
- Máquinas de café.
- Objetos decorativos.
- Equipamentos de lazer.

Os objetos deverão possuir identificação quando necessário para interação com o motor de simulação.

Uma cadeira, por exemplo, deverá poder ser reservada e ocupada por um funcionário.

---

## 5. Tecnologias sugeridas

As tecnologias abaixo são sugestões iniciais.

O Claude Code deverá avaliar sua compatibilidade, manutenção, licenciamento e adequação antes de definir a stack definitiva.

### 5.1. Frontend

- React.
- TypeScript.
- Vite ou framework equivalente.
- Zustand, caso necessário para gerenciamento de estado.
- Tailwind CSS ou solução equivalente.

### 5.2. Renderização 3D

#### Three.js

Biblioteca responsável pela renderização tridimensional no navegador.

#### React Three Fiber

Integração declarativa entre React e Three.js.

Deverá facilitar a organização dos componentes da cena 3D.

#### React Three Drei

Biblioteca complementar para React Three Fiber.

Poderá auxiliar em:

- Carregamento de modelos.
- Controle de câmera.
- Iluminação.
- Animações.
- Sombras.
- Interações.
- Otimização da cena.

### 5.3. Modelos tridimensionais

Utilizar preferencialmente os formatos:

- GLTF.
- GLB.

Avaliar as seguintes fontes de modelos:

- Kenney.
- Quaternius.
- Mixamo.
- Modelos próprios desenvolvidos no Blender.

Verificar as licenças antes de incorporar qualquer asset ao projeto.

### 5.4. Animações

Avaliar o Mixamo para obtenção de personagens e animações compatíveis.

Utilizar o sistema de animações do Three.js e os recursos do React Three Drei.

Animações desejadas:

- Idle.
- Caminhada.
- Sentar.
- Levantar.
- Trabalhar no computador.
- Digitar.
- Conversar.
- Participar de reunião.
- Descansar.
- Tomar café.
- Cumprimentar.
- Aguardar.
- Apresentar informações.

Algumas animações poderão precisar de adaptação ou criação no Blender.

### 5.5. Navegação dos personagens

Inicialmente, implementar navegação baseada em waypoints.

Futuramente, avaliar:

- Recast Navigation.
- NavMesh.
- Algoritmo A*.
- Sistemas de prevenção de colisões.
- Navegação dinâmica.

Evitar implementar um sistema complexo de movimentação antes de validar a necessidade.

### 5.6. Modelagem e personalização

Utilizar Blender quando necessário para:

- Ajustar modelos.
- Personalizar personagens.
- Criar roupas.
- Alterar características físicas.
- Criar objetos.
- Ajustar esqueletos.
- Adaptar animações.
- Otimizar modelos.

---

## 6. Sistema de funcionários

Cada funcionário deverá possuir uma identidade individual.

Inicialmente, os funcionários serão entidades simuladas.

Futuramente, poderão representar agentes reais de inteligência artificial.

### 6.1. Características

Cada funcionário poderá possuir:

- Identificador único.
- Nome.
- Avatar.
- Cargo.
- Departamento.
- Especialidade.
- Competências.
- Senioridade.
- Gestor.
- Estação de trabalho.
- Estado atual.
- Localização.
- Tarefa atual.
- Agenda.
- Histórico de atividades.
- Data de contratação.
- Projetos associados.

### 6.2. Personalização visual

Permitir futuramente a configuração de:

- Cabelo.
- Cor de cabelo.
- Roupas.
- Acessórios.
- Características físicas.
- Cores.
- Estilo visual.

Não será necessário criar um modelo completamente diferente para cada funcionário.

Preferencialmente, utilizar modelos-base com esqueletos compatíveis e variações visuais.

### 6.3. Estilo dos avatares

Priorizar inicialmente personagens estilizados em low-poly.

Benefícios esperados:

- Menor consumo de recursos.
- Facilidade de personalização.
- Reutilização de animações.
- Possibilidade de renderizar vários funcionários.
- Identidade visual consistente.
- Menor complexidade de desenvolvimento.

O estilo visual definitivo deverá ser validado com o usuário.

---

## 7. Estados dos funcionários

Cada funcionário deverá possuir uma máquina de estados.

Estados iniciais sugeridos:

- AVAILABLE
- WORKING
- FOCUSED
- WALKING
- IN_MEETING
- IN_INTERVIEW
- ON_BREAK
- AT_LEISURE
- WAITING
- OFFLINE

Estados futuros relacionados aos agentes:

- QUEUED
- THINKING
- EXECUTING
- USING_TOOL
- WAITING_APPROVAL
- BLOCKED
- REVIEWING
- COMPLETED
- FAILED
- CANCELLED

Os estados técnicos deverão ser separados dos estados visuais quando necessário.

Por exemplo:

Um agente executando uma ferramenta poderá ser representado visualmente como um funcionário trabalhando no computador.

### 7.1. Transições

Exemplo de fluxo:

1. Funcionário está disponível.
2. Recebe uma tarefa.
3. Caminha até sua estação.
4. Senta na cadeira.
5. Inicia o trabalho.
6. Executa a animação correspondente.
7. Conclui a tarefa.
8. Retorna ao estado disponível.

Outro exemplo:

1. Funcionário recebe uma reunião agendada.
2. Aguarda o horário.
3. Levanta da cadeira.
4. Caminha até a sala de reuniões.
5. Ocupa um assento disponível.
6. Participa da reunião.
7. Finaliza a reunião.
8. Retorna à estação de trabalho.

A lógica de negócio não deverá depender exclusivamente da execução das animações.

---

## 8. Motor de simulação

O motor de simulação deverá ser independente da interface 3D.

Essa é uma das principais decisões arquiteturais do projeto.

A interface 3D deverá representar visualmente o estado do sistema.

Ela não deverá ser responsável por controlar diretamente as regras empresariais.

### 8.1. Responsabilidades

O motor deverá controlar:

- Funcionários.
- Estados.
- Departamentos.
- Hierarquias.
- Agendas.
- Reuniões.
- Contratações.
- Tarefas.
- Ocupação de ambientes.
- Relógio virtual.
- Eventos.
- Transições de estado.
- Disponibilidade de recursos.

### 8.2. Relógio de simulação

Implementar futuramente:

- Horário virtual.
- Pausa.
- Continuação.
- Controle de velocidade.
- Avanço de tempo.
- Início e término de expediente.
- Horários de reuniões.
- Horários de descanso.

O usuário deverá conseguir observar a rotina da empresa acontecendo.

### 8.3. Comportamentos

Exemplos:

- Funcionário chega à empresa.
- Caminha até sua mesa.
- Trabalha.
- Participa de reunião.
- Vai tomar café.
- Descansa.
- Retorna ao trabalho.
- Finaliza uma atividade.
- Encerra o expediente.

Inicialmente, esses comportamentos deverão utilizar regras determinísticas e simulações controladas.

Não utilizar inteligência artificial para decidir cada movimentação.

---

## 9. Arquitetura orientada a eventos

O sistema deverá considerar uma arquitetura orientada a eventos.

Isso não significa que seja necessário utilizar microserviços ou brokers externos inicialmente.

Eventos internos tipados são suficientes para o MVP.

### 9.1. Exemplos de eventos

- CompanyCreated
- DepartmentCreated
- EmployeeCreated
- EmployeeHired
- EmployeeStatusChanged
- EmployeeLocationChanged
- EmployeeMovementRequested
- EmployeeArrived
- EmployeeAssignedToDesk
- EmployeeStartedWork
- EmployeeFinishedWork
- VacancyOpened
- CandidateCreated
- InterviewScheduled
- InterviewStarted
- InterviewCompleted
- MeetingScheduled
- MeetingStarted
- MeetingCompleted
- TaskCreated
- TaskAssigned
- TaskStarted
- TaskCompleted
- TaskFailed
- ProjectCreated

### 9.2. Estrutura de evento

Exemplo conceitual:

    {
      id: string,
      type: string,
      occurredAt: string,
      entityId: string,
      correlationId: string,
      schemaVersion: number,
      payload: object
    }

### 9.3. Fluxo arquitetural

    Ação do usuário
          |
          v
    Camada de aplicação
          |
          v
    Validação de domínio
          |
          v
    Motor de simulação
          |
          v
    Atualização de estado
          |
          v
    Publicação de eventos
          |
          v
    Interface 3D e painéis

A interface deverá reagir às alterações de estado e aos eventos relevantes.

Não é obrigatório utilizar Event Sourcing completo.

A decisão deverá considerar a complexidade e as necessidades reais do projeto.

---

## 10. Organização arquitetural

Priorizar inicialmente um monólito modular.

Evitar microserviços prematuros.

### Estrutura conceitual sugerida

    src/
      domain/
        employees/
        departments/
        meetings/
        recruitment/
        tasks/
        projects/
        events/

      application/
        commands/
        queries/
        use-cases/
        services/

      simulation/
        engine/
        clock/
        scheduler/
        state-machines/
        behaviors/
        occupancy/
        navigation/

      world3d/
        scene/
        camera/
        environments/
        characters/
        animations/
        objects/
        interactions/
        navigation/

      ui/
        components/
        panels/
        dashboards/
        controls/

      persistence/
        repositories/
        snapshots/
        migrations/

      integrations/
        agents/
        eartrack/
        repositories/
        knowledge/

      shared/
        types/
        utilities/
        contracts/

A estrutura é conceitual.

O Claude Code deverá propor a organização definitiva considerando as necessidades reais da implementação.

---

## 11. Estrutura organizacional

A empresa deverá possuir departamentos e hierarquias.

### 11.1. Diretoria

Representa o usuário responsável pela empresa.

Responsabilidades futuras:

- Criar projetos.
- Aprovar contratações.
- Definir prioridades.
- Acompanhar resultados.
- Aprovar ações importantes.
- Consultar gerentes.
- Gerenciar custos.

### 11.2. Departamento de produto

Possíveis cargos:

- Product Manager.
- Product Owner.
- Business Analyst.

Responsabilidades futuras:

- Levantamento de requisitos.
- Planejamento.
- Refinamento.
- Priorização.
- Definição de critérios de aceite.

### 11.3. Departamento de engenharia

Possíveis cargos:

- Engineering Manager.
- Software Architect.
- Tech Lead.
- Frontend Developer.
- Backend Developer.
- Full Stack Developer.
- Mobile Developer.
- DevOps Engineer.

Responsabilidades futuras:

- Arquitetura.
- Desenvolvimento.
- Revisão de código.
- Infraestrutura.
- Manutenção.
- Documentação técnica.

### 11.4. Departamento de qualidade

Possíveis cargos:

- QA Engineer.
- Test Automation Engineer.
- Security Engineer.

Responsabilidades futuras:

- Testes.
- Validação.
- Análise de segurança.
- Identificação de regressões.
- Verificação de critérios de aceite.

### 11.5. Departamento de design

Possíveis cargos:

- Product Designer.
- UX Designer.
- UI Designer.

Responsabilidades futuras:

- Pesquisa.
- Prototipagem.
- Experiência do usuário.
- Identidade visual.
- Design de interfaces.

### 11.6. Recursos humanos

Responsabilidades iniciais simuladas:

- Abertura de vagas.
- Seleção de candidatos.
- Entrevistas.
- Contratações.
- Organização de funcionários.

Futuramente, poderá representar um mecanismo de criação e configuração de novos agentes especializados.

---

## 12. Sistema de contratação

O sistema deverá simular um processo de contratação.

### Fluxo sugerido

1. Diretor identifica a necessidade de um funcionário.
2. Diretor abre uma vaga.
3. Define o cargo.
4. Define o departamento.
5. Define as competências desejadas.
6. O sistema disponibiliza candidatos fictícios.
7. Diretor seleciona um candidato.
8. Uma entrevista é agendada.
9. Entrevistador e candidato se deslocam até a sala.
10. A entrevista acontece visualmente.
11. Diretor analisa o candidato.
12. Diretor aprova ou rejeita a contratação.
13. Funcionário contratado recebe uma estação.
14. Funcionário passa a integrar a empresa.
15. Funcionário inicia suas atividades.

### Evolução futura

A contratação poderá representar a criação de um agente real.

O processo poderá configurar:

- System prompt.
- Modelo de inteligência artificial.
- Ferramentas disponíveis.
- Permissões.
- Especialidades.
- Limites de execução.
- Limites de custo.
- Fontes de conhecimento.
- Gestor responsável.

Não implementar essa configuração real no MVP.

---

## 13. Sistema de reuniões

O sistema deverá permitir reuniões simuladas.

Tipos possíveis:

- Daily.
- Planning.
- Refinamento.
- Retrospectiva.
- Reunião técnica.
- Reunião de arquitetura.
- Reunião com cliente.
- Entrevista.
- Reunião gerencial.

### Fluxo inicial

1. Reunião é criada.
2. Participantes são selecionados.
3. Sala é reservada.
4. Horário é definido.
5. Funcionários recebem o compromisso.
6. Funcionários se deslocam até a sala.
7. Participantes ocupam os assentos.
8. Reunião é iniciada.
9. Animações são executadas.
10. Reunião é encerrada.
11. Funcionários retornam às atividades.

Validar conflitos de agenda e capacidade das salas.

### Evolução futura

As reuniões poderão representar:

- Comunicação entre agentes.
- Discussões arquiteturais.
- Revisões técnicas.
- Análise de requisitos.
- Planejamento de projetos.
- Resolução de problemas.
- Reuniões reais capturadas pelo Eartrack.

As reuniões reais entre agentes deverão possuir limites de iterações, orçamento e critérios de encerramento.

Evitar conversas infinitas entre agentes.

---

## 14. Sistema de tarefas e projetos

Inicialmente, implementar tarefas fictícias.

Cada tarefa poderá possuir:

- Identificador.
- Título.
- Descrição.
- Projeto.
- Responsável.
- Prioridade.
- Estado.
- Dependências.
- Data de criação.
- Prazo.
- Critérios de aceite.
- Histórico.

Estados sugeridos:

- BACKLOG
- TODO
- IN_PROGRESS
- BLOCKED
- IN_REVIEW
- DONE
- CANCELLED

A conclusão de uma tarefa simulada poderá ocorrer por regras do motor de simulação.

Futuramente, a conclusão deverá depender de resultados reais e verificáveis.

### Evolução futura

- Épicas.
- Features.
- Histórias.
- Bugs.
- Tarefas técnicas.
- Dependências.
- Board de desenvolvimento.
- Pull requests.
- Revisões.
- Testes.
- Aprovações.
- Releases.

Avaliar a reutilização ou integração das funcionalidades já existentes no Eartrack antes de desenvolver recursos duplicados.

---

# ROADMAP DE DESENVOLVIMENTO

---

## Fase 0 — Fundação arquitetural

### Objetivo

Construir uma base técnica sólida e preparada para evolução.

### Atividades

- Avaliar a stack tecnológica.
- Definir a estrutura do projeto.
- Configurar TypeScript.
- Configurar lint.
- Configurar testes.
- Configurar ambiente de desenvolvimento.
- Definir contratos de domínio.
- Definir sistema de eventos.
- Criar motor de simulação inicial.
- Criar cena 3D mínima.
- Separar domínio e renderização.
- Registrar decisões arquiteturais.

### Critérios de aceite

- Projeto executa localmente.
- Cena 3D é renderizada.
- Motor de simulação funciona independentemente da cena.
- Eventos podem ser publicados e consumidos.
- Testes básicos são executados.
- Estrutura arquitetural está documentada.

---

## Fase 1 — Construção do ambiente 3D

### Objetivo

Construir a primeira versão visual da empresa.

### Atividades

- Criar planta inicial.
- Criar ambientes.
- Adicionar iluminação.
- Implementar câmera.
- Adicionar móveis.
- Criar estações de trabalho.
- Criar sala de reuniões.
- Criar sala de entrevistas.
- Criar área de descanso.
- Adicionar personagens iniciais.
- Implementar seleção de objetos.
- Implementar seleção de personagens.

### Critérios de aceite

- Usuário consegue navegar pelo ambiente.
- Empresa possui identidade visual consistente.
- Personagens são renderizados corretamente.
- Objetos podem ser selecionados.
- Câmera funciona adequadamente.
- Desempenho é aceitável no dispositivo de teste.

### Checkpoint obrigatório

Apresentar a primeira versão visual ao usuário.

Validar:

- Estilo dos personagens.
- Estilo do escritório.
- Iluminação.
- Perspectiva.
- Escala.
- Distribuição dos ambientes.
- Experiência de navegação.

Não investir em dezenas de ambientes antes dessa aprovação.

---

## Fase 2 — Avatares e movimentação

### Objetivo

Transformar personagens estáticos em funcionários animados.

### Atividades

- Carregar modelos GLB ou GLTF.
- Configurar esqueletos.
- Implementar animações.
- Implementar transições entre animações.
- Implementar movimentação por waypoints.
- Implementar rotação dos personagens.
- Implementar ocupação de cadeiras.
- Implementar identificação visual.
- Implementar indicadores de estado.
- Implementar personalização básica.

### Critérios de aceite

- Funcionário consegue caminhar.
- Funcionário consegue sentar.
- Funcionário consegue levantar.
- Funcionário consegue trabalhar.
- Funcionário consegue participar de reunião.
- Funcionário consegue mudar de ambiente.
- Animações correspondem ao estado.
- Múltiplos personagens funcionam simultaneamente.
- Personagens não ocupam indevidamente o mesmo assento.

---

## Fase 3 — Motor empresarial simulado

### Objetivo

Simular uma empresa funcionando.

### Atividades

- Criar departamentos.
- Criar cargos.
- Criar hierarquias.
- Implementar agendas.
- Implementar relógio virtual.
- Implementar rotina empresarial.
- Implementar tarefas fictícias.
- Implementar reuniões.
- Implementar horários de descanso.
- Implementar máquinas de estado.
- Implementar histórico de atividades.
- Implementar persistência inicial.

### Critérios de aceite

- Funcionários possuem rotina.
- Funcionários recebem tarefas.
- Funcionários mudam de estado.
- Funcionários participam de reuniões.
- Funcionários utilizam áreas de descanso.
- Eventos podem ser acompanhados.
- Simulação pode ser pausada.
- Estado pode ser restaurado após recarregar.

---

## Fase 4 — Gestão e contratação

### Objetivo

Permitir que o usuário gerencie a empresa simulada.

### Atividades

- Criar interface de gestão.
- Criar vagas.
- Gerar candidatos fictícios.
- Agendar entrevistas.
- Simular entrevistas.
- Contratar funcionários.
- Atribuir departamentos.
- Atribuir gestores.
- Atribuir estações de trabalho.
- Consultar histórico.
- Criar tarefas.
- Criar projetos fictícios.
- Acompanhar funcionários.

### Critérios de aceite

O usuário deverá conseguir:

1. Abrir uma vaga.
2. Selecionar um candidato.
3. Agendar uma entrevista.
4. Visualizar a entrevista acontecendo.
5. Contratar o funcionário.
6. Atribuir uma mesa.
7. Atribuir uma tarefa.
8. Acompanhar o funcionário trabalhando.
9. Consultar seu histórico.

---

## MARCO DE VALIDAÇÃO DO MVP

Ao concluir as fases 0 a 4, o projeto deverá possuir uma empresa virtual 3D funcional.

Todos os comportamentos deverão ser simulados.

Não deverá existir dependência obrigatória de inteligência artificial.

O usuário deverá aprovar:

- Experiência visual.
- Organização da empresa.
- Comportamento dos funcionários.
- Fluxos empresariais.
- Contratação.
- Reuniões.
- Arquitetura.
- Desempenho.

Somente após essa aprovação iniciar as fases seguintes.

---

# EVOLUÇÃO FUTURA COM INTELIGÊNCIA ARTIFICIAL

---

## Fase 5 — Fundação da arquitetura de agentes

### Objetivo

Transformar funcionários simulados em possíveis agentes reais.

### Tecnologias a avaliar

- Claude Agent SDK.
- LangGraph.
- Strands Agents.
- PydanticAI.
- Implementação própria de orquestração.
- MCP.

Não utilizar todos os frameworks simultaneamente.

Avaliar qual abordagem atende melhor às necessidades do projeto.

### Atividades

- Criar contrato de execução de agentes.
- Criar adaptador de execução simulada.
- Criar adaptador de execução real.
- Definir capacidades por cargo.
- Definir ferramentas por cargo.
- Definir permissões.
- Definir system prompts.
- Implementar filas de execução.
- Implementar cancelamento.
- Implementar timeout.
- Implementar retries controlados.
- Implementar limites de orçamento.
- Implementar rastreamento de execução.
- Implementar aprovação humana.

### Conceito

    Funcionário virtual
          |
          v
    Perfil e capacidades
          |
          v
    Orquestrador
          |
          v
    Agente de inteligência artificial
          |
          v
    Ferramentas autorizadas
          |
          v
    Resultado verificável
          |
          v
    Eventos de execução
          |
          v
    Representação visual em 3D

O avatar não será o agente propriamente dito.

O avatar será a representação visual do agente.

### Critérios de aceite

- Uma tarefa aprovada pode iniciar um agente real.
- O estado da execução é exibido na empresa.
- Falhas são representadas corretamente.
- Execuções podem ser canceladas.
- Custos são registrados.
- Ferramentas respeitam permissões.
- A execução possui rastreabilidade.

---

## Fase 6 — Desenvolvimento real de software

### Objetivo

Permitir que os funcionários desenvolvam projetos reais.

### Atividades

- Integrar repositórios Git.
- Criar ambientes isolados de execução.
- Associar agentes a projetos.
- Implementar branches por tarefa.
- Implementar desenvolvimento de funcionalidades.
- Implementar revisão de código.
- Implementar testes automatizados.
- Implementar pull requests.
- Implementar aprovação humana.
- Registrar alterações.
- Registrar decisões técnicas.

### Exemplo de fluxo

1. Diretor cria um projeto.
2. Product Owner analisa os requisitos.
3. Arquiteto propõe uma arquitetura.
4. Diretor aprova a arquitetura.
5. Tech Lead organiza as tarefas.
6. Desenvolvedores recebem tarefas.
7. Agentes implementam as funcionalidades.
8. QA executa testes.
9. Revisor analisa o código.
10. Pull request é criado.
11. Responsável humano aprova.
12. Alterações são integradas.
13. Projeto recebe atualização.

Cada etapa deverá possuir evidências verificáveis.

Um agente não deverá declarar uma tarefa concluída apenas porque produziu uma resposta textual.

### Segurança

- Isolar ambientes de execução.
- Utilizar credenciais de menor privilégio.
- Proteger segredos.
- Limitar ferramentas.
- Restringir acesso a repositórios.
- Validar comandos.
- Exigir aprovação para ações sensíveis.
- Impedir alterações não autorizadas em produção.
- Registrar ações para auditoria.

---

## Fase 7 — Memória corporativa e RAG

### Objetivo

Construir uma empresa capaz de acumular conhecimento ao longo do tempo.

A arquitetura deverá permitir que os agentes consultem informações relevantes antes de tomar decisões.

### 7.1. Fontes de conhecimento

- Documentação.
- Requisitos.
- Código-fonte autorizado.
- Decisões arquiteturais.
- ADRs.
- Reuniões.
- Transcrições.
- Tarefas.
- Bugs.
- Pull requests.
- Revisões.
- Testes.
- Histórico de projetos.
- Informações fornecidas pelo usuário.

### 7.2. Camadas de conhecimento

#### Conhecimento individual

Informações relacionadas às responsabilidades e experiências de um funcionário.

#### Conhecimento departamental

Informações compartilhadas entre funcionários de um departamento.

#### Conhecimento de projeto

Informações específicas de determinado projeto.

#### Conhecimento corporativo

Informações compartilhadas pela empresa, respeitando permissões.

### 7.3. Pipeline de conhecimento

    Fonte de informação
          |
          v
    Ingestão
          |
          v
    Normalização
          |
          v
    Classificação
          |
          v
    Metadados e permissões
          |
          v
    Indexação
          |
          v
    Recuperação
          |
          v
    Construção de contexto
          |
          v
    Agente de inteligência artificial

### 7.4. Tecnologias a avaliar

- PostgreSQL.
- pgvector.
- Bancos vetoriais especializados.
- Busca textual.
- Busca híbrida.
- Embeddings.
- Reranking.
- MCP para disponibilização de ferramentas e conhecimento.

A escolha deverá ser baseada em testes de recuperação e necessidades reais.

### 7.5. Metadados

Cada informação deverá possuir, quando aplicável:

- Identificador.
- Projeto.
- Departamento.
- Origem.
- Autor.
- Data de criação.
- Data de atualização.
- Versão.
- Permissões.
- Classificação.
- Estado de validade.

### 7.6. Governança do conhecimento

Distinguir:

- Fatos registrados.
- Hipóteses.
- Sugestões.
- Decisões aprovadas.
- Informações desatualizadas.
- Informações rejeitadas.

Permitir correção, atualização e exclusão.

A recuperação deverá respeitar permissões antes de disponibilizar conteúdo ao agente.

Impedir vazamento de informações entre projetos.

RAG não significa que o modelo está sendo treinado automaticamente.

### Critérios de aceite

- Agentes recuperam informações relevantes.
- Respostas apresentam fontes.
- Conhecimento é atualizado.
- Projetos possuem isolamento.
- Informações desatualizadas são identificáveis.
- Recuperação pode ser avaliada por testes.
- Decisões anteriores podem ser consultadas.

---

## Fase 8 — Integração com Eartrack

### Objetivo

Integrar reuniões reais ao fluxo de funcionamento da empresa virtual.

O Eartrack deverá ser avaliado como uma fonte de inteligência de produto e conhecimento corporativo.

Evitar reconstruir funcionalidades que já existem no Eartrack.

### Possíveis integrações

- Captura de reuniões.
- Transcrição.
- Identificação de requisitos.
- Identificação de decisões.
- Identificação de dúvidas.
- Planejamento de reuniões.
- Geração de insights.
- Criação de épicas.
- Criação de tarefas.
- Criação de bugs.
- Geração de prompts de desenvolvimento.
- Atualização de conhecimento.

### Exemplo de fluxo

1. Usuário realiza uma reunião com um cliente.
2. Eartrack captura a reunião mediante autorização.
3. A reunião é transcrita.
4. Informações relevantes são identificadas.
5. O conhecimento do projeto é atualizado.
6. Product Owner virtual analisa os requisitos.
7. Arquiteto virtual avalia impactos técnicos.
8. Tarefas são propostas.
9. Diretor aprova as tarefas.
10. Desenvolvedores virtuais recebem as atividades.
11. Agentes executam o desenvolvimento.
12. QA valida os resultados.
13. Diretor acompanha toda a operação na empresa 3D.

### Arquitetura de integração

Avaliar:

- APIs.
- Webhooks.
- Eventos.
- Contratos compartilhados.
- Autenticação.
- Autorização.
- Idempotência.
- Versionamento.

Inspecionar as interfaces reais do Eartrack antes de definir a integração.

Não inventar APIs ou funcionalidades existentes.

### Privacidade

- Solicitar autorização para captura de reuniões.
- Definir políticas de retenção.
- Controlar acesso às transcrições.
- Proteger informações confidenciais.
- Permitir exclusão de dados.

---

## Fase 9 — Gerentes inteligentes

### Objetivo

Permitir que o diretor converse com funcionários e gerentes virtuais.

### Exemplos de perguntas

- Como está o projeto X?
- Quais tarefas estão bloqueadas?
- Qual foi a última decisão arquitetural?
- Por que determinada tecnologia foi escolhida?
- Quanto custou o desenvolvimento desta funcionalidade?
- Quais funcionários estão disponíveis?
- Existe algum risco técnico?
- Qual é o estado dos testes?
- O que foi discutido na última reunião?
- Quais requisitos ainda não foram esclarecidos?
- Quais projetos precisam de atenção?

### Comportamento esperado

O gerente deverá:

1. Identificar a intenção do usuário.
2. Identificar o projeto relacionado.
3. Verificar permissões.
4. Recuperar informações relevantes.
5. Consultar ferramentas quando necessário.
6. Consolidar os resultados.
7. Apresentar uma resposta fundamentada.
8. Informar as fontes utilizadas.
9. Informar quando não possuir conhecimento suficiente.

Os gerentes poderão consultar outros agentes quando necessário.

Essas consultas deverão possuir limites e rastreabilidade.

---

## Fase 10 — Gestão de múltiplos projetos

### Objetivo

Permitir que a empresa desenvolva e gerencie vários projetos simultaneamente.

### Funcionalidades futuras

- Criação de projetos.
- Associação de funcionários.
- Alocação de equipes.
- Priorização.
- Distribuição de recursos.
- Isolamento de conhecimento.
- Isolamento de repositórios.
- Controle de orçamento.
- Controle de custos por projeto.
- Controle de custos por agente.
- Gerenciamento de credenciais.
- Relatórios.
- Indicadores de qualidade.
- Histórico de execução.

A empresa poderá futuramente expandir sua estrutura física virtual conforme sua operação cresce.

---

## 15. Observabilidade

A observabilidade deverá evoluir junto com o projeto.

Registrar inicialmente:

- Eventos.
- Alterações de estado.
- Erros.
- Atividades.
- Transições.
- Identificadores de correlação.

Futuramente, registrar:

- Execuções de agentes.
- Chamadas de ferramentas.
- Tokens utilizados.
- Custos.
- Latência.
- Falhas.
- Retries.
- Aprovações.
- Resultados.
- Versões de prompts.
- Versões de modelos.
- Métricas de recuperação RAG.

Avaliar ferramentas como OpenTelemetry quando houver necessidade.

Não registrar segredos ou informações sensíveis indevidamente.

---

## 16. Performance do ambiente 3D

Considerar desde o início:

- Modelos low-poly.
- Reutilização de materiais.
- Reutilização de geometrias.
- Reutilização de animações.
- Instancing quando aplicável.
- Carregamento sob demanda.
- Otimização de texturas.
- Controle de sombras.
- Controle de iluminação.
- Frustum culling.
- Level of Detail quando necessário.
- Limitação de atualizações desnecessárias.
- Separação entre estado de renderização e estado empresarial.

Evitar atualizar toda a interface React a cada frame.

O motor de simulação não deverá depender da taxa de renderização.

Definir metas de desempenho após estabelecer o dispositivo-alvo.

Medir antes de otimizar prematuramente.

---

## 17. Estratégia de testes

### Testes unitários

- Máquinas de estado.
- Regras empresariais.
- Agendamento.
- Contratação.
- Ocupação de salas.
- Ocupação de estações.
- Transições inválidas.
- Relógio de simulação.

### Testes de integração

- Comandos.
- Eventos.
- Persistência.
- Motor de simulação.
- Comunicação entre módulos.

### Testes ponta a ponta

- Contratação completa.
- Criação de reunião.
- Participação de funcionários.
- Atribuição de tarefa.
- Conclusão de atividade.
- Restauração de estado.

### Testes futuros de IA

- Qualidade das respostas.
- Recuperação de conhecimento.
- Utilização de ferramentas.
- Cumprimento de permissões.
- Isolamento entre projetos.
- Consumo de tokens.
- Custos.
- Regressões.
- Robustez.
- Qualidade do código produzido.

---

## 18. Conceitos arquiteturais a explorar

Este projeto também possui um objetivo educacional.

Durante sua evolução, explorar quando apropriado:

- Domain-Driven Design.
- Clean Architecture.
- Arquitetura hexagonal.
- Arquitetura orientada a eventos.
- Máquinas de estado.
- Monólitos modulares.
- Sistemas distribuídos.
- Filas.
- Processamento assíncrono.
- Idempotência.
- Observabilidade.
- Orquestração de agentes.
- Agentic workflows.
- Tool calling.
- MCP.
- RAG.
- Context engineering.
- Prompt engineering.
- Avaliação de agentes.
- Human-in-the-loop.
- Segurança de agentes.
- Governança de inteligência artificial.
- Gerenciamento de custos.
- Engenharia de software com IA.

Não aplicar padrões apenas por motivos educacionais.

Cada padrão deverá resolver um problema concreto.

Documentar os motivos de sua adoção.

---

## 19. Persistência

Inicialmente, utilizar uma solução simples de persistência.

Avaliar armazenamento local ou outra alternativa adequada ao MVP.

Persistir:

- Funcionários.
- Departamentos.
- Estado empresarial.
- Tarefas.
- Reuniões.
- Contratações.
- Relógio.
- Histórico relevante.

Futuramente, avaliar PostgreSQL e armazenamento de artefatos.

Considerar:

- Versionamento de schema.
- Migrações.
- Backups.
- Integridade.
- Recuperação.
- Controle de concorrência.

---

## 20. Regras de desenvolvimento

- Desenvolver incrementalmente.
- Evitar complexidade prematura.
- Manter módulos independentes.
- Separar regras empresariais da interface 3D.
- Utilizar contratos tipados.
- Registrar decisões arquiteturais.
- Criar testes para regras críticas.
- Validar funcionalidades antes de avançar.
- Não implementar integrações futuras antecipadamente.
- Não utilizar agentes reais no MVP.
- Não duplicar funcionalidades existentes no Eartrack sem avaliação.
- Manter documentação atualizada.
- Não declarar funcionalidades concluídas sem testes.
- Não inventar resultados de testes.
- Não introduzir dependências desnecessárias.
- Solicitar aprovação para mudanças arquiteturais relevantes.
- Solicitar aprovação para mudanças visuais relevantes.
- Priorizar uma experiência visual agradável.
- Permitir acesso às ações principais também por painéis, sem depender exclusivamente da cena 3D.

---

## 21. Instruções para o Claude Code

Você deverá atuar como arquiteto de software e engenheiro responsável pela implementação incremental deste projeto.

Antes de implementar qualquer funcionalidade:

1. Leia integralmente este documento.
2. Analise o ambiente de desenvolvimento.
3. Inspecione o repositório, caso exista.
4. Identifique as tecnologias disponíveis.
5. Avalie as bibliotecas sugeridas.
6. Identifique riscos técnicos.
7. Proponha uma arquitetura inicial.
8. Proponha uma estrutura de diretórios.
9. Explique as decisões arquiteturais.
10. Apresente alternativas quando houver escolhas relevantes.
11. Defina critérios de aceite.
12. Organize as atividades em tarefas menores.

### Primeira entrega esperada

Apresente um planejamento técnico detalhado exclusivamente para:

- Fase 0: Fundação arquitetural.
- Fase 1: Construção do ambiente 3D.

O planejamento deverá conter:

- Stack recomendada.
- Justificativa das tecnologias.
- Arquitetura proposta.
- Estrutura de diretórios.
- Dependências.
- Estratégia de renderização.
- Estratégia de utilização de modelos 3D.
- Estratégia de animações.
- Estratégia de gerenciamento de estado.
- Estratégia de testes.
- Riscos.
- Ordem de implementação.
- Critérios de aceite.

Aguarde a aprovação do usuário antes de iniciar decisões irreversíveis ou mudanças significativas.

### Durante a implementação

A cada incremento:

1. Explique o objetivo.
2. Implemente a funcionalidade.
3. Execute os testes disponíveis.
4. Informe os resultados reais.
5. Informe limitações.
6. Explique como validar manualmente.
7. Atualize a documentação.
8. Registre decisões arquiteturais.
9. Apresente os próximos passos.

Não avance automaticamente para as fases de inteligência artificial.

A prioridade é construir uma empresa virtual visualmente agradável, funcional e arquiteturalmente preparada para evolução.

---

## 22. Definição de sucesso do MVP

O MVP será considerado bem-sucedido quando o usuário conseguir visualizar e gerenciar uma empresa virtual em funcionamento.

A empresa deverá possuir:

- Ambiente 3D.
- Funcionários animados.
- Departamentos.
- Estações de trabalho.
- Salas de reuniões.
- Área de lazer.
- Rotinas empresariais.
- Contratação.
- Entrevistas.
- Tarefas simuladas.
- Reuniões simuladas.
- Estados observáveis.
- Histórico.
- Persistência.
- Motor de simulação independente.

O projeto deverá funcionar sem depender de inteligência artificial.

A arquitetura deverá permitir que os funcionários simulados sejam substituídos progressivamente por agentes reais, sem exigir a reconstrução completa do ambiente visual.

---

## 23. Visão de longo prazo

Transformar o laboratório em uma empresa virtual de tecnologia operada por agentes de inteligência artificial, com supervisão humana.

Uma plataforma capaz de:

- Receber requisitos.
- Planejar projetos.
- Contratar agentes especializados.
- Organizar equipes.
- Realizar reuniões.
- Definir arquiteturas.
- Desenvolver software.
- Revisar código.
- Executar testes.
- Acumular conhecimento.
- Consultar decisões anteriores.
- Gerenciar múltiplos projetos.
- Controlar custos.
- Apresentar resultados.
- Integrar reuniões reais através do Eartrack.

O usuário será o diretor da empresa.

A interface 3D será a representação visual de uma infraestrutura real de desenvolvimento de software baseada em inteligência artificial.

O objetivo não é apenas criar uma empresa fictícia.

É construir progressivamente uma empresa digital capaz de executar trabalho real, mantendo controle, segurança, rastreabilidade e supervisão humana.
