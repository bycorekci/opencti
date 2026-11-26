import React from 'react';
import { graphql } from 'react-relay';
import {
  VulnerabilitiesLinesPaginationQuery,
  VulnerabilitiesLinesPaginationQuery$variables,
  VulnerabilitiesOrdering,
} from '@components/arsenal/__generated__/VulnerabilitiesLinesPaginationQuery.graphql';
import { VulnerabilitiesLines_data$data } from '@components/arsenal/__generated__/VulnerabilitiesLines_data.graphql';
import VulnerabilityCreation from './vulnerabilities/VulnerabilityCreation';
import Security from '../../../utils/Security';
import { KNOWLEDGE_KNPARTICIPATE, KNOWLEDGE_KNUPDATE } from '../../../utils/hooks/useGranted';
import useQueryLoading from '../../../utils/hooks/useQueryLoading';
import { usePaginationLocalStorage } from '../../../utils/hooks/useLocalStorage';
import useAuth from '../../../utils/hooks/useAuth';
import { emptyFilterGroup, useBuildEntityTypeBasedFilterContext } from '../../../utils/filters/filtersUtils';
import { useFormatter } from '../../../components/i18n';
import Breadcrumbs from '../../../components/Breadcrumbs';
import DataTable from '../../../components/dataGrid/DataTable';
import { UsePreloadedPaginationFragment } from '../../../utils/hooks/usePreloadedPaginationFragment';
import useConnectedDocumentModifier from '../../../utils/hooks/useConnectedDocumentModifier';
import { Box, Stack } from '@mui/material';
import { defaultRender } from '../../../components/dataGrid/dataTableUtils';
import OpenAevRowMark from '../common/xtm/counterpart/openaev/OpenAevRowMark';
import OpenCrqRowMark from '../common/xtm/counterpart/opencrq/OpenCrqRowMark';
import useEntityListColumns from '../../../components/dataGrid/useEntityListColumns';

const LOCAL_STORAGE_KEY = 'vulnerabilities';

// Attributes its line fragment fetches that are not default columns: they are displayed without another request.
const VULNERABILITIES_FETCHED_COLUMNS = ['confidence'];

// Attributes the list can be sorted on (VulnerabilitiesOrdering).
const VULNERABILITIES_SORTABLE_COLUMNS = ['confidence', 'created', 'created_at', 'creator', 'modified', 'name', 'updated_at', 'x_opencti_cvss_attack_vector', 'x_opencti_cvss_base_score', 'x_opencti_cvss_base_severity', 'x_opencti_workflow_id'] as const satisfies readonly VulnerabilitiesOrdering[];

const vulnerabilityLineFragment = graphql`
  fragment VulnerabilitiesLine_node on Vulnerability {
    id
    name
    x_opencti_cvss_base_severity
    created
    modified
    confidence
    entity_type
    draftVersion {
      draft_id
      draft_operation
    }
    objectMarking {
      id
      definition_type
      definition
      x_opencti_order
      x_opencti_color
    }
    objectLabel {
      id
      value
      color
    }
    creators {
      id
      name
    }
  }
`;

const vulnerabilitiesLinesQuery = graphql`
  query VulnerabilitiesLinesPaginationQuery(
    $search: String
    $count: Int!
    $cursor: ID
    $orderBy: VulnerabilitiesOrdering
    $orderMode: OrderingMode
    $filters: FilterGroup
  ) {
    ...VulnerabilitiesLines_data
    @arguments(
      search: $search
      count: $count
      cursor: $cursor
      orderBy: $orderBy
      orderMode: $orderMode
      filters: $filters
    )
  }
`;

const vulnerabilitiesLinesFragment = graphql`
  fragment VulnerabilitiesLines_data on Query
  @argumentDefinitions(
    search: { type: "String" }
    count: { type: "Int", defaultValue: 25 }
    cursor: { type: "ID" }
    orderBy: { type: "VulnerabilitiesOrdering", defaultValue: name }
    orderMode: { type: "OrderingMode", defaultValue: asc }
    filters: { type: "FilterGroup" }
  )
  @refetchable(queryName: "VulnerabilitiesLinesRefetchQuery") {
    vulnerabilities(
      search: $search
      first: $count
      after: $cursor
      orderBy: $orderBy
      orderMode: $orderMode
      filters: $filters
    ) @connection(key: "Pagination_vulnerabilities") {
      edges {
        node {
          id
          name
          description
          ...VulnerabilitiesLine_node
        }
      }
      pageInfo {
        endCursor
        hasNextPage
        globalCount
      }
    }
  }
`;

const Vulnerabilities = () => {
  const { t_i18n } = useFormatter();
  const { setTitle } = useConnectedDocumentModifier();
  setTitle(t_i18n('Vulnerabilities | Arsenal'));
  const {
    platformModuleHelpers: { isRuntimeFieldEnable },
  } = useAuth();

  const initialValues = {
    searchTerm: '',
    sortBy: 'name',
    orderAsc: true,
    openExports: false,
    filters: emptyFilterGroup,
  };
  const isRuntimeSort = isRuntimeFieldEnable() ?? false;
  const { viewStorage, helpers: storageHelpers, paginationOptions } = usePaginationLocalStorage<VulnerabilitiesLinesPaginationQuery$variables>(
    LOCAL_STORAGE_KEY,
    initialValues,
  );

  const {
    filters,
  } = viewStorage;

  const contextFilters = useBuildEntityTypeBasedFilterContext('Vulnerability', filters);
  const queryPaginationOptions = {
    ...paginationOptions,
    filters: contextFilters,
  } as unknown as VulnerabilitiesLinesPaginationQuery$variables;

  const queryRef = useQueryLoading<VulnerabilitiesLinesPaginationQuery>(
    vulnerabilitiesLinesQuery,
    queryPaginationOptions,
  );

  const defaultDataColumns = {
    name: {
      percentWidth: 28,
      render: (data: { id: string; name: string; draftVersion?: unknown }) => (
        <Stack direction="row" sx={{ alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
          <Box sx={{ minWidth: 0 }}>{defaultRender(data.name, !!data.draftVersion)}</Box>
          <OpenAevRowMark objectId={data.id} />
          <OpenCrqRowMark objectId={data.id} />
        </Stack>
      ),
    },
    x_opencti_cvss_base_severity: {},
    objectLabel: {},
    created: {},
    modified: {},
    creator: { isSortable: isRuntimeSort },
  };
  const { dataColumns, availableColumns } = useEntityListColumns('Vulnerability', defaultDataColumns, VULNERABILITIES_SORTABLE_COLUMNS, VULNERABILITIES_FETCHED_COLUMNS);

  const preloadedPaginationOptions = {
    linesQuery: vulnerabilitiesLinesQuery,
    linesFragment: vulnerabilitiesLinesFragment,
    queryRef,
    nodePath: ['vulnerabilities', 'pageInfo', 'globalCount'],
    setNumberOfElements: storageHelpers.handleSetNumberOfElements,
  } as UsePreloadedPaginationFragment<VulnerabilitiesLinesPaginationQuery>;

  return (
    <div data-testid="vulnerability-page">
      <Breadcrumbs elements={[{ label: t_i18n('Arsenal') }, { label: t_i18n('Vulnerabilities'), current: true }]} />
      {queryRef && (
        <DataTable
          dataColumns={dataColumns}
          availableColumns={availableColumns}
          columnsScopeLabel={t_i18n('Vulnerabilities')}
          resolvePath={(data: VulnerabilitiesLines_data$data) => (data?.vulnerabilities?.edges || []).map((n) => n?.node)}
          storageKey={LOCAL_STORAGE_KEY}
          initialValues={initialValues}
          contextFilters={contextFilters}
          preloadedPaginationProps={preloadedPaginationOptions}
          lineFragment={vulnerabilityLineFragment}
          exportContext={{ entity_type: 'Vulnerability' }}
          createButton={(
            <Security needs={[KNOWLEDGE_KNUPDATE, KNOWLEDGE_KNPARTICIPATE]}>
              <VulnerabilityCreation paginationOptions={queryPaginationOptions} />
            </Security>
          )}
        />
      )}
    </div>
  );
};

export default Vulnerabilities;
