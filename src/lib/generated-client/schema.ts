// This file is auto-generated. Do not edit manually.
// @generated
/* eslint-disable */
// biome-ignore-all lint: This file is auto-generated
// biome-ignore-all assist: This file is auto-generated
// biome-ignore-all syntax: This file is auto-generated
import type { IntrospectionQuery } from 'graphql';
export const schema = {
	__schema: {
		queryType: {
			name: 'Query',
			kind: 'OBJECT'
		},
		mutationType: null,
		subscriptionType: null,
		types: [
			{
				kind: 'OBJECT',
				name: 'Address',
				fields: [
					{
						name: 'streetAddress',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'locality',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'region',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'postalCode',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'countryCode',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'SCALAR',
				name: 'String'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'AddressInput',
				inputFields: [
					{
						name: 'streetAddress',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						}
					},
					{
						name: 'locality',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'region',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'postalCode',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'countryCode',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						}
					}
				]
			},
			{
				kind: 'SCALAR',
				name: 'BigInt'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'BigIntWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BigInt',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BigInt',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'BigInt',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BigIntWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BigIntWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'BigIntWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'SCALAR',
				name: 'Boolean'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'BooleanWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Boolean',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Boolean',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BooleanWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'BooleanWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'BooleanWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'OBJECT',
				name: 'CandidateHit',
				fields: [
					{
						name: 'name',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'party',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'rs',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'electionType',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Int',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'date',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'SCALAR',
				name: 'Int'
			},
			{
				kind: 'OBJECT',
				name: 'CandidateResult',
				fields: [
					{
						name: 'name',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'votes',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Float',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'elected',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Boolean',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'SCALAR',
				name: 'Float'
			},
			{
				kind: 'SCALAR',
				name: 'Date'
			},
			{
				kind: 'SCALAR',
				name: 'DateTime'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'DateTimeWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateTime',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateTime',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'DateTime',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateTimeWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateTimeWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'DateTimeWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'DateWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Date',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Date',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'Date',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DateWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'DateWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'SCALAR',
				name: 'Decimal'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'DecimalWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Decimal',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Decimal',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'Decimal',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DecimalWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'DecimalWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'DecimalWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'OBJECT',
				name: 'ElectionDate',
				fields: [
					{
						name: 'electionType',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						},
						args: []
					},
					{
						name: 'date',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'ElectionTypeOption',
				fields: [
					{
						name: 'electionType',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Int',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'electionDescription',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'EligibleGemeinden',
				fields: [
					{
						name: 'rsList',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'SCALAR',
				name: 'EmailAddress'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'FloatWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Float',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Float',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'FloatWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'FloatWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'FloatWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'IntWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Int',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Int',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'IntWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'IntWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'IntWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'SCALAR',
				name: 'JSON'
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'JSONWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'JSON',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'JSON',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'JSON',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'JSON',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'JSONWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'JSONWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'JSONWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'OBJECT',
				name: 'Legend',
				fields: [
					{
						name: 'type',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'min',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'max',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'partyName',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'color',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'entries',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'LegendEntry',
									kind: 'OBJECT',
									ofType: null
								}
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'LegendEntry',
				fields: [
					{
						name: 'name',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'color',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'MandateDirect',
				fields: [
					{
						name: 'name',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'party',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'percent',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'seat',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Boolean',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'MandateList',
				fields: [
					{
						name: 'name',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'party',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'listPlace',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'MapModes',
				fields: [
					{
						name: 'possibleModes',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'selectedMode',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'PartyOption',
				fields: [
					{
						name: 'nameShort',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'partyFamilyId',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Int',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'SCALAR',
				name: 'PersonName'
			},
			{
				kind: 'SCALAR',
				name: 'PhoneNumber'
			},
			{
				kind: 'OBJECT',
				name: 'Query',
				fields: [
					{
						name: 'electionTypes',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'ElectionTypeOption',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'allElectionDates',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'ElectionDate',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'mapModes',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'MapModes',
								kind: 'OBJECT',
								ofType: null
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						]
					},
					{
						name: 'parties',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'PartyOption',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						]
					},
					{
						name: 'wahlkreisMandates',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'WahlkreisMandates',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: [
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						]
					},
					{
						name: 'candidateResults',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'CandidateResult',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'rs',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'party',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'station',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							}
						]
					},
					{
						name: 'searchCandidates',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'CandidateHit',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: [
							{
								name: 'q',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						]
					},
					{
						name: 'eligibleGemeinden',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'EligibleGemeinden',
								kind: 'OBJECT',
								ofType: null
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						]
					},
					{
						name: 'regionData',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'RegionData',
								kind: 'OBJECT',
								ofType: null
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'mapMode',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'mapInformation',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'party',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							},
							{
								name: 'voteType',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							},
							{
								name: 'rs',
								type: {
									kind: 'LIST',
									ofType: {
										kind: 'NON_NULL',
										ofType: {
											name: 'String',
											kind: 'SCALAR',
											ofType: null
										}
									}
								}
							},
							{
								name: 'ballots',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							}
						]
					},
					{
						name: 'regionBreakdowns',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'RegionBreakdown',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: [
							{
								name: 'electionType',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'date',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'mapMode',
								type: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							},
							{
								name: 'rs',
								type: {
									kind: 'LIST',
									ofType: {
										kind: 'NON_NULL',
										ofType: {
											name: 'String',
											kind: 'SCALAR',
											ofType: null
										}
									}
								}
							},
							{
								name: 'voteType',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							},
							{
								name: 'ballots',
								type: {
									kind: 'SCALAR',
									name: 'String',
									ofType: null
								}
							}
						]
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'RegionBreakdown',
				fields: [
					{
						name: 'key',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'turnout',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'eligible',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'seatTotal',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						},
						args: []
					},
					{
						name: 'postalElsewhere',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Boolean',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'stations',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Int',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'stationsMissing',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'Int',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'rows',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'RegionBreakdownRow',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'RegionBreakdownRow',
				fields: [
					{
						name: 'partyName',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'families',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'Int',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'color',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'votePercent',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'voteCount',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						},
						args: []
					},
					{
						name: 'seats',
						type: {
							kind: 'SCALAR',
							name: 'Int',
							ofType: null
						},
						args: []
					},
					{
						name: 'candidate',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'RegionData',
				fields: [
					{
						name: 'keyField',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'legend',
						type: {
							kind: 'OBJECT',
							name: 'Legend',
							ofType: null
						},
						args: []
					},
					{
						name: 'items',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'RegionItem',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'OBJECT',
				name: 'RegionItem',
				fields: [
					{
						name: 'key',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'color',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'turnoutPercent',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'votePercent',
						type: {
							kind: 'SCALAR',
							name: 'Float',
							ofType: null
						},
						args: []
					},
					{
						name: 'partyName',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						},
						args: []
					},
					{
						name: 'families',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'Int',
									kind: 'SCALAR',
									ofType: null
								}
							}
						},
						args: []
					},
					{
						name: 'notCompeting',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						},
						args: []
					}
				],
				interfaces: []
			},
			{
				kind: 'ENUM',
				name: 'SortingParameter',
				enumValues: [
					{
						name: 'asc'
					},
					{
						name: 'desc'
					}
				]
			},
			{
				kind: 'INPUT_OBJECT',
				name: 'StringWhereInputArgument',
				inputFields: [
					{
						name: 'eq',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'ne',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'in',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'String',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'notIn',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'String',
									kind: 'SCALAR',
									ofType: null
								}
							}
						}
					},
					{
						name: 'isNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'isNotNull',
						type: {
							kind: 'SCALAR',
							name: 'Boolean',
							ofType: null
						}
					},
					{
						name: 'gt',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'gte',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'lt',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'lte',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'like',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'ilike',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'notLike',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'notIlike',
						type: {
							kind: 'SCALAR',
							name: 'String',
							ofType: null
						}
					},
					{
						name: 'AND',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'StringWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'OR',
						type: {
							kind: 'LIST',
							ofType: {
								kind: 'NON_NULL',
								ofType: {
									name: 'StringWhereInputArgument',
									kind: 'INPUT_OBJECT',
									ofType: null
								}
							}
						}
					},
					{
						name: 'NOT',
						type: {
							kind: 'INPUT_OBJECT',
							name: 'StringWhereInputArgument',
							ofType: null
						}
					}
				]
			},
			{
				kind: 'OBJECT',
				name: 'WahlkreisMandates',
				fields: [
					{
						name: 'districtId',
						type: {
							kind: 'NON_NULL',
							ofType: {
								name: 'String',
								kind: 'SCALAR',
								ofType: null
							}
						},
						args: []
					},
					{
						name: 'direct',
						type: {
							kind: 'OBJECT',
							name: 'MandateDirect',
							ofType: null
						},
						args: []
					},
					{
						name: 'list',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'MandateList',
										kind: 'OBJECT',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'rs',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						},
						args: []
					},
					{
						name: 'bezirke',
						type: {
							kind: 'NON_NULL',
							ofType: {
								kind: 'LIST',
								ofType: {
									kind: 'NON_NULL',
									ofType: {
										name: 'String',
										kind: 'SCALAR',
										ofType: null
									}
								}
							}
						},
						args: []
					}
				],
				interfaces: []
			}
		],
		directives: []
	}
} as IntrospectionQuery;
