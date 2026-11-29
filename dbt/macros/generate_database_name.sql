{# Multi-user lab mode: the Lab Companion runs the shared project with --vars "{lab_db: LAB_<USER>}" so
   each attendee's staging views and marts land in their own database. Standalone: the target's BANKING_HOL. #}
{% macro generate_database_name(custom_database_name=none, node=none) -%}
    {%- if custom_database_name is not none -%}
        {{ custom_database_name | trim }}
    {%- else -%}
        {{ var('lab_db', target.database) }}
    {%- endif -%}
{%- endmacro %}
